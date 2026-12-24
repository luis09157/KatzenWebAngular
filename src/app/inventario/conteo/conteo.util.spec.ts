import { Producto } from '../../shared/inventario.models';
import {
  buscarPorCodigo,
  conteoNuevo,
  diferencia,
  filasParaAplicar,
  leerBorrador,
  quitar,
  registrar,
  renglonesHuerfanos,
  resumen,
  sinContar,
  sugerencias,
} from './conteo.util';

const p = (id: string, extra: Partial<Producto> = {}): Producto =>
  ({ id, codigo_barras: `75${id}`, nombre: `Producto ${id}`, stock_actual: 10, unidad_medida: 'unidad', activo: true, ...extra }) as Producto;

describe('Conteo de inventario (spec 136)', () => {
  const cat = [
    p('1', { nombre: 'Croqueta adulto 2 kg', marca: 'Nupec' }),
    p('2', { nombre: 'Shampoo avena', pdvCodigo: 'ELE-22', stock_actual: 3 }),
    p('3', { nombre: 'Collar rojo', activo: false }),
    p('4', { nombre: 'Croqueta cachorro', stock_actual: 0 }),
  ];

  it('encuentra por código de barras o de Eleventa, sin espacios ni mayúsculas; no los ocultos', () => {
    expect(buscarPorCodigo(cat, ' 751 ')?.id).toBe('1');
    expect(buscarPorCodigo(cat, 'ele-22')?.id).toBe('2');
    expect(buscarPorCodigo(cat, '753')).toBeNull();
    expect(buscarPorCodigo(cat, '')).toBeNull();
  });

  it('sugiere por nombre o marca con varias palabras y sin acentos', () => {
    expect(sugerencias(cat, 'croq').map((x) => x.id)).toEqual(['1', '4']);
    expect(sugerencias(cat, 'nupec 2').map((x) => x.id)).toEqual(['1']);
    expect(sugerencias(cat, 'collar')).toEqual([]);
    expect(sugerencias(cat, '  ')).toEqual([]);
  });

  it('registrar suma lecturas del mismo producto y lo sube arriba', () => {
    let c = conteoNuevo();
    c = registrar(c, cat[0], 4);
    c = registrar(c, cat[1], 2);
    c = registrar(c, cat[0], 3);
    expect(c.renglones.map((r) => [r.productoId, r.contado, r.lecturas])).toEqual([
      ['1', 7, 2],
      ['2', 2, 1],
    ]);
    expect(c.renglones[0].enSistema).toBe(10);
  });

  it('reemplazar corrige lo contado', () => {
    let c = registrar(conteoNuevo(), cat[0], 4);
    c = registrar(c, cat[0], 9, 'reemplazar');
    expect(c.renglones[0].contado).toBe(9);
  });

  it('cantidades inválidas se rechazan con mensaje', () => {
    expect(() => registrar(conteoNuevo(), cat[0], -1)).toThrowError(/0 o más/);
    expect(() => registrar(conteoNuevo(), cat[0], NaN)).toThrowError(/0 o más/);
    expect(() => registrar(conteoNuevo(), cat[0], 5_000_000)).toThrowError(/demasiado grande/);
  });

  it('diferencias y resumen (faltan, sobran, sin contar)', () => {
    let c = registrar(conteoNuevo(), cat[0], 8); // faltan 2
    c = registrar(c, cat[1], 5); // sobran 2
    c = registrar(c, cat[3], 0); // igual
    expect(diferencia(c.renglones[0])).toBe(0);
    expect(resumen(c, cat)).toEqual({ contados: 3, conDiferencia: 2, faltan: 1, sobran: 1, sinContar: 0 });
    expect(sinContar(quitar(c, '1'), cat).map((x) => x.id)).toEqual(['1']);
  });

  it('al aplicar compara con la existencia de ESE momento y omite lo que ya cuadra', () => {
    let c = registrar(conteoNuevo(), cat[0], 8);
    c = registrar(c, cat[1], 3);
    // Mientras contaban se vendieron 2 croquetas: el sistema dice 8 = lo contado.
    const ahora = [p('1', { stock_actual: 8 }), p('2', { stock_actual: 3 }), p('4')];
    expect(filasParaAplicar(c, ahora)).toEqual([]);
    const otro = [p('1', { stock_actual: 10 }), p('2', { stock_actual: 1 })];
    const filas = filasParaAplicar(c, otro);
    expect(filas.map((f) => [f.productoId, f.existenciaAnterior, f.existencia, f.accion])).toEqual([
      ['2', 1, 3, 'actualizar'],
      ['1', 10, 8, 'actualizar'],
    ]);
  });

  it('productos borrados mientras se contaba se reportan aparte', () => {
    const c = registrar(conteoNuevo(), cat[0], 1);
    expect(renglonesHuerfanos(c, [p('2')]).map((r) => r.productoId)).toEqual(['1']);
    expect(filasParaAplicar(c, [p('2')])).toEqual([]);
  });

  it('borrador: lee lo guardado y descarta lo dañado', () => {
    const c = registrar(conteoNuevo(), cat[0], 4);
    expect(leerBorrador(JSON.stringify(c))?.renglones.length).toBe(1);
    expect(leerBorrador('{no json')).toBeNull();
    expect(leerBorrador(null)).toBeNull();
    expect(leerBorrador(JSON.stringify({ version: 2 }))).toBeNull();
    const malo = { ...c, renglones: [...c.renglones, { productoId: 'x', contado: -3, enSistema: 1 }] };
    expect(leerBorrador(JSON.stringify(malo))?.renglones.length).toBe(1);
  });
});
