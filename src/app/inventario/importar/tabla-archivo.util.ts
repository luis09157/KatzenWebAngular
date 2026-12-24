/**
 * Spec 133 — leer la lista de productos que la clínica ya tiene: Excel (.xlsx), CSV o lo copiado de
 * una hoja de cálculo (texto separado por tabuladores). Devuelve una tabla de celdas en texto.
 * Funciones puras (sin Firebase). Para .xlsx solo se usa `fflate` (descomprimir) y el DOMParser del
 * navegador: sin librerías de hojas de cálculo con fallas de seguridad conocidas.
 */
import { unzipSync, strFromU8 } from 'fflate';

export type Tabla = string[][];

/** Más filas que esto no se leen (evita que un archivo enorme congele la pantalla). */
export const MAX_FILAS_ARCHIVO = 5000;

export class ArchivoNoLegibleError extends Error {}

/** Elige el separador más probable de la primera línea con datos. */
export function detectarSeparador(texto: string): ',' | ';' | '\t' {
  const linea = (texto.split(/\r?\n/).find((l) => l.trim()) || '').replace(/"[^"]*"/g, '');
  const cuenta = (c: string) => linea.split(c).length - 1;
  const tab = cuenta('\t');
  const pc = cuenta(';');
  const coma = cuenta(',');
  if (tab > 0 && tab >= pc && tab >= coma) return '\t';
  if (pc > coma) return ';';
  return ',';
}

/** CSV/TSV con comillas al estilo Excel ("a, b" y "" dentro de comillas). */
export function leerTextoSeparado(texto: string, separador?: ',' | ';' | '\t'): Tabla {
  const t = String(texto ?? '').replace(/^\uFEFF/, '');
  const sep = separador ?? detectarSeparador(t);
  const filas: Tabla = [];
  let fila: string[] = [];
  let celda = '';
  let enComillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (enComillas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          celda += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        celda += c;
      }
      continue;
    }
    if (c === '"' && celda === '') {
      enComillas = true;
    } else if (c === sep) {
      fila.push(celda);
      celda = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
      if (filas.length > MAX_FILAS_ARCHIVO) break;
    } else {
      celda += c;
    }
  }
  if (celda !== '' || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return limpiarTabla(filas);
}

/** Quita filas vacías del final y espacios sobrantes de cada celda. */
export function limpiarTabla(filas: Tabla): Tabla {
  const out = filas.slice(0, MAX_FILAS_ARCHIVO + 1).map((f) => f.map((c) => String(c ?? '').trim()));
  while (out.length && out[out.length - 1].every((c) => c === '')) out.pop();
  return out;
}

/** «B12» → índice de columna 1 (A=0). */
export function columnaDeReferencia(ref: string): number {
  const letras = /^([A-Z]+)/i.exec(ref || '')?.[1]?.toUpperCase() || '';
  let n = 0;
  for (const l of letras) n = n * 26 + (l.charCodeAt(0) - 64);
  return n - 1;
}

/** Número de serie de Excel (días desde 1899-12-30) → «aaaa-mm-dd». */
export function fechaDeSerieExcel(serie: number): string {
  if (!Number.isFinite(serie) || serie < 1 || serie > 2958465) return '';
  const ms = Math.round((serie - 25569) * 86400000);
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

function xml(texto: string): Document {
  return new DOMParser().parseFromString(texto, 'application/xml');
}

function porNombre(nodo: Document | Element, nombre: string): Element[] {
  return Array.from(nodo.getElementsByTagNameNS('*', nombre));
}

function textoDe(el: Element | undefined): string {
  if (!el) return '';
  // <si> puede traer varios <t> (texto con formato): se juntan.
  const ts = porNombre(el, 't');
  return ts.length ? ts.map((t) => t.textContent || '').join('') : el.textContent || '';
}

/** Ruta del archivo de la PRIMERA hoja del libro (según workbook.xml y sus relaciones). */
function rutaPrimeraHoja(archivos: Record<string, Uint8Array>): string {
  const wb = archivos['xl/workbook.xml'];
  const rels = archivos['xl/_rels/workbook.xml.rels'];
  if (wb && rels) {
    const hoja = porNombre(xml(strFromU8(wb)), 'sheet')[0];
    const rid = hoja?.getAttribute('r:id') || hoja?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = porNombre(xml(strFromU8(rels)), 'Relationship').find((r) => r.getAttribute('Id') === rid);
    const target = rel?.getAttribute('Target') || '';
    if (target) {
      const ruta = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
      if (archivos[ruta]) return ruta;
    }
  }
  const primera = Object.keys(archivos)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]))[0];
  if (!primera) throw new ArchivoNoLegibleError('El archivo de Excel no tiene hojas.');
  return primera;
}

/**
 * Lee la primera hoja de un .xlsx. Las fechas quedan como número de serie (texto); el que las use
 * las convierte con `fechaDeSerieExcel`. Celdas con fórmula: se toma el último valor calculado.
 */
export function leerXlsx(bytes: Uint8Array): Tabla {
  let archivos: Record<string, Uint8Array>;
  try {
    archivos = unzipSync(bytes, {
      filter: (f) => f.name === 'xl/sharedStrings.xml' || f.name.startsWith('xl/workbook.xml') || f.name.startsWith('xl/_rels/') || f.name.startsWith('xl/worksheets/sheet'),
    });
  } catch {
    throw new ArchivoNoLegibleError('No se pudo abrir el archivo. Guárdalo como «Libro de Excel (.xlsx)» o como CSV y vuelve a intentar.');
  }
  const compartidos = archivos['xl/sharedStrings.xml'] ? porNombre(xml(strFromU8(archivos['xl/sharedStrings.xml'])), 'si').map((si) => textoDe(si)) : [];
  const hoja = xml(strFromU8(archivos[rutaPrimeraHoja(archivos)]));
  const filas: Tabla = [];
  for (const row of porNombre(hoja, 'row')) {
    const indice = Number(row.getAttribute('r')) - 1;
    const destino = Number.isInteger(indice) && indice >= 0 ? indice : filas.length;
    if (destino > MAX_FILAS_ARCHIVO) break;
    const fila: string[] = [];
    for (const c of porNombre(row, 'c')) {
      const col = c.getAttribute('r') ? columnaDeReferencia(c.getAttribute('r')!) : fila.length;
      const tipo = c.getAttribute('t') || 'n';
      const v = porNombre(c, 'v')[0]?.textContent ?? '';
      let valor = '';
      if (tipo === 's') valor = compartidos[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = textoDe(porNombre(c, 'is')[0]);
      else if (tipo === 'b') valor = v === '1' ? 'VERDADERO' : 'FALSO';
      else valor = v;
      while (fila.length < col) fila.push('');
      fila[col] = valor;
    }
    while (filas.length < destino) filas.push([]);
    filas[destino] = fila;
  }
  return limpiarTabla(filas);
}

/** Abre un archivo elegido por la persona: .xlsx, .csv o .txt. */
export async function leerArchivoTabla(archivo: File): Promise<Tabla> {
  const nombre = (archivo.name || '').toLowerCase();
  if (nombre.endsWith('.xls')) {
    throw new ArchivoNoLegibleError('Ese es el formato viejo de Excel (.xls). Ábrelo en Excel y guárdalo como «Libro de Excel (.xlsx)» o como CSV.');
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const esZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (esZip || nombre.endsWith('.xlsx')) return leerXlsx(bytes);
  let texto = new TextDecoder('utf-8').decode(bytes);
  // Excel en Windows guarda CSV en Windows-1252: los acentos salen como «�».
  if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(bytes);
  return leerTextoSeparado(texto);
}
