import { strToU8, zipSync } from 'fflate';
import { ArchivoNoLegibleError, leerArchivoTabla, leerXlsx } from './tabla-archivo.util';

/** Arma un .xlsx mínimo como lo guarda Excel (cadenas compartidas, celdas con hueco, dos hojas). */
function xlsx(hoja1: string, compartidas: string[], opts: { hoja2?: string; sinWorkbook?: boolean } = {}): Uint8Array {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files: Record<string, Uint8Array> = {
    'xl/sharedStrings.xml': strToU8(`<?xml version="1.0"?><sst ${ns}>${compartidas.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0"?><worksheet ${ns}><sheetData>${hoja1}</sheetData></worksheet>`),
  };
  if (opts.hoja2) files['xl/worksheets/sheet2.xml'] = strToU8(`<?xml version="1.0"?><worksheet ${ns}><sheetData>${opts.hoja2}</sheetData></worksheet>`);
  if (!opts.sinWorkbook) {
    // La primera hoja del libro es sheet2 (el usuario la movió al frente).
    const primera = opts.hoja2 ? 'sheet2.xml' : 'sheet1.xml';
    files['xl/workbook.xml'] = strToU8(
      `<?xml version="1.0"?><workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Inventario" sheetId="1" r:id="rId9"/></sheets></workbook>`
    );
    files['xl/_rels/workbook.xml.rels'] = strToU8(
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Target="worksheets/${primera}"/></Relationships>`
    );
  }
  return zipSync(files);
}

describe('Importar inventario: Excel .xlsx (spec 133)', () => {
  it('lee cadenas compartidas, números, celdas vacías intermedias y texto en línea', () => {
    const t = leerXlsx(
      xlsx(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>` +
          `<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>7</v></c><c r="C2"><v>289.5</v></c></row>` +
          `<row r="4"><c r="A4" t="inlineStr"><is><t>Hueso</t></is></c><c r="C4" t="b"><v>1</v></c></row>`,
        ['Nombre', 'Precio', 'Croqueta &amp; más']
      )
    );
    expect(t).toEqual([
      ['Nombre', '', 'Precio'],
      ['Croqueta & más', '7', '289.5'],
      [],
      ['Hueso', '', 'VERDADERO'],
    ]);
  });

  it('usa la primera hoja según el libro, no la primera por nombre de archivo', () => {
    const t = leerXlsx(xlsx(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`, ['Hoja vieja', 'Hoja buena'], { hoja2: `<row r="1"><c r="A1" t="s"><v>1</v></c></row>` }));
    expect(t).toEqual([['Hoja buena']]);
  });

  it('sin workbook.xml toma sheet1', () => {
    const t = leerXlsx(xlsx(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`, ['Solo'], { sinWorkbook: true }));
    expect(t).toEqual([['Solo']]);
  });

  it('un archivo que no es Excel da un mensaje entendible', () => {
    expect(() => leerXlsx(strToU8('no soy un zip'))).toThrowError(ArchivoNoLegibleError);
  });

  it('.xls viejo: pide guardarlo como .xlsx o CSV', async () => {
    await expectAsync(leerArchivoTabla(new File(['x'], 'inventario.xls'))).toBeRejectedWithError(ArchivoNoLegibleError, /\.xlsx/);
  });

  it('CSV guardado por Excel en Windows (acentos en Windows-1252)', async () => {
    // «Categoría;Existencia» en Windows-1252: í = 0xED
    const bytes = new Uint8Array([...strToU8('Categor'), 0xed, ...strToU8('a;Existencia\nVacuna;3')]);
    const t = await leerArchivoTabla(new File([bytes], 'inv.csv'));
    expect(t[0][0]).toBe('Categoría');
    expect(t[1]).toEqual(['Vacuna', '3']);
  });

  it('.xlsx elegido desde el navegador', async () => {
    const bytes = xlsx(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`, ['Nombre']);
    const t = await leerArchivoTabla(new File([bytes], 'Inventario.XLSX'));
    expect(t).toEqual([['Nombre']]);
  });
});
