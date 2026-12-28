import test from 'node:test';
import assert from 'node:assert/strict';
import {
  armarDeshacer,
  armarEscritura,
  armarEscrituraPrecios,
  compararExistencias,
  compararPrecios,
  csv,
  horasDesdeUltimaVenta,
  razonesParaNoAplicar,
} from './existencias.lib.mjs';

const fila = (codigo, existencia, extra = {}) => ({
  codigo,
  descripcion: codigo,
  existencia,
  pcosto: 50,
  pventa: 100,
  departamento: 'Petshop',
  ...extra,
});
const web = (codigo, stock_actual, extra = {}) => ({
  pdvCodigo: codigo,
  codigo_barras: codigo,
  nombre: codigo,
  stock_actual,
  precio_compra: 50,
  precio_venta: 100,
  origenPdv: 'eleventa',
  activo: true,
  ...extra,
});
const codigos = (l) => l.map((x) => x.codigo);

test('cambia solo lo distinto y el negativo queda en 0 y en la lista por contar', () => {
  const r = compararExistencias(
    [fila('A', 5), fila('B', 3), fila('C', -2)],
    { a: web('A', 9), b: web('B', 3), c: web('C', 4) },
    {}
  );
  assert.deepEqual(
    r.cambios.map((c) => [c.codigo, c.antes, c.despues]),
    [
      ['A', 9, 5],
      ['C', 4, 0],
    ]
  );
  assert.equal(r.iguales, 1);
  assert.deepEqual(codigos(r.negativos), ['C']);
  assert.equal(r.precios.length, 0);
});

test('-1 en Eleventa es «no lleva inventario»: no se toca ni se manda a contar', () => {
  const r = compararExistencias(
    [fila('KTZ001', -1, { descripcion: 'Consulta' }), fila('BACO001', -1)],
    { a: web('KTZ001', 0), b: web('BACO001', 0) },
    {}
  );
  assert.deepEqual(codigos(r.noLlevanInventario), ['KTZ001']);
  assert.equal(r.cambios.length + r.negativos.length, 0);
});

test('no toca lo que ya se movió en la web después de la carga, salvo que se pida', () => {
  const movs = {
    m1: { producto_id: 'a', origenPdv: 'eleventa', created_at: '2026-09-01T07:00:00Z' },
    m2: { producto_id: 'a', tipo: 'salida', created_at: '2026-10-01T07:00:00Z' },
    m3: { producto_id: 'b', tipo: 'salida', created_at: '2026-08-01T07:00:00Z' },
    m4: { producto_id: 'b', origenPdv: 'eleventa', created_at: '2026-09-01T07:00:00Z' },
  };
  const args = [[fila('A', 1), fila('B', 1)], { a: web('A', 2), b: web('B', 2) }, movs];
  const r = compararExistencias(...args);
  assert.deepEqual(codigos(r.conMovimientosWeb), ['A']);
  assert.deepEqual(codigos(r.cambios), ['B']);
  assert.equal(compararExistencias(...args, { incluirConMovimientos: true }).cambios.length, 2);
});

test('baños, pruebas, paquetes, borrados y códigos repetidos no se tocan', () => {
  const r = compararExistencias(
    [fila('BACO001', 7), fila('EXAM009', 1), fila('KTZ066', 3), fila('BORRADO', 3), fila('DUP', 3), fila('NUEVO', 3)],
    {
      a: web('BACO001', 0),
      b: web('EXAM009', 0),
      c: web('KTZ066', 0, { esKit: true }),
      d: web('BORRADO', 0, { activo: false }),
      e: web('DUP', 0),
      f: web('DUP', 1),
      g: web('VIEJO', 6),
      h: web('SOLOWEB', 6, { origenPdv: undefined }),
    },
    {}
  );
  assert.equal(r.cambios.length, 0);
  assert.deepEqual(codigos(r.codigosRepetidos), ['DUP']);
  assert.deepEqual(codigos(r.nuevos), ['NUEVO']);
  assert.deepEqual(codigos(r.yaNoEstan), ['VIEJO']);
});

test('la escritura nunca lleva precios y deshacer respeta lo vendido después', () => {
  const r = compararExistencias([fila('A', 5, { pventa: 200 }), fila('B', 5)], { a: web('A', 9), b: web('B', 9) }, {});
  assert.deepEqual(codigos(r.precios), ['A']);
  let n = 0;
  const u = armarEscritura(r.cambios, { ahora: 'hoy', motivo: 'x', nuevoId: () => `m${++n}` });
  assert.deepEqual(Object.keys(u).sort(), [
    'Katzen/Inventario/Movimientos/m1',
    'Katzen/Inventario/Movimientos/m2',
    'Katzen/Inventario/Productos/a/stock_actual',
    'Katzen/Inventario/Productos/a/updated_at',
    'Katzen/Inventario/Productos/b/stock_actual',
    'Katzen/Inventario/Productos/b/updated_at',
  ]);
  const d = armarDeshacer(r.cambios, { a: web('A', 5), b: web('B', 4) });
  assert.deepEqual(
    d.regresar.map((c) => [c.codigo, c.despues]),
    [['A', 9]]
  );
  assert.deepEqual(codigos(d.movidos), ['B']);
});

test('no aplica con copia vieja, sin fecha o incompleta', () => {
  const ahora = new Date('2027-01-05T01:00:00Z'); // 4-ene 19:00 en Monterrey
  assert.equal(horasDesdeUltimaVenta('2027-01-04 18:00:00.0000', ahora), 1);
  const bien = { esperados: 10, encontrados: 10 };
  assert.deepEqual(razonesParaNoAplicar(bien, '2027-01-04 18:00:00.0000', { ahora }), []);
  assert.equal(razonesParaNoAplicar(bien, '2026-08-31 18:00:00.0000', { ahora }).length, 1);
  assert.equal(razonesParaNoAplicar(bien, null, { ahora }).length, 1);
  assert.equal(razonesParaNoAplicar({ esperados: 10, encontrados: 8 }, '2027-01-04 18:00:00', { ahora }).length, 1);
  assert.equal(razonesParaNoAplicar({ esperados: 0, encontrados: 0 }, '2027-01-04 18:00:00', { ahora }).length, 1);
});

test('csv: acentos, códigos largos como texto y comas', () => {
  const t = csv(
    [
      ['codigo', 'Código'],
      ['nombre', 'Producto'],
    ],
    [{ codigo: '7501234567890', nombre: 'Croqueta, 2kg' }]
  );
  assert.equal(t, '\ufeffCódigo,Producto\r\n"=""7501234567890""","Croqueta, 2kg"\r\n');
});

test('precios: quita el 16% importado, respeta lo editado y alcanza a los servicios movidos', () => {
  const imp = ['A', 'B', 'C', 'KTZ024', 'EXAM002'].map((c) => ({ pdvCodigo: c, precio_venta: 116 }));
  const r = compararPrecios(
    [fila('A', 1, { pventa: 120 }), ...['B', 'C', 'KTZ024', 'EXAM002'].map((c) => fila(c, 1))],
    imp,
    {
      a: web('A', 1, { precio_venta: 116 }),
      b: web('B', 1, { precio_venta: 130 }),
      c: web('C', 1),
      osh: web('KTZ024', 0, { precio_venta: 116, activo: false }),
    },
    {
      s1: { nombre: 'OSH', precio_venta: 116, precio_costo: 100, origenProductoId: 'osh' },
      s2: { nombre: 'Citología', precio_venta: 116, pdvCodigo: 'EXAM002' },
      s3: { nombre: 'Consulta General', precio_venta: 250 },
    }
  );
  assert.deepEqual(
    r.cambios.map((c) => [c.ruta, c.despues]),
    [
      ['Katzen/Inventario/Productos/a', 120],
      ['Katzen/ServiciosClinica/s1', 100],
      ['Katzen/ServiciosClinica/s2', 100],
    ]
  );
  assert.deepEqual(codigos(r.cambiadosAMano), ['B']);
  assert.equal(r.iguales, 1);
  assert.deepEqual(codigos(r.costoMayor), ['KTZ024']);
  assert.deepEqual(armarEscrituraPrecios(r.cambios.slice(0, 1), 'hoy'), {
    'Katzen/Inventario/Productos/a/precio_venta': 120,
    'Katzen/Inventario/Productos/a/updated_at': 'hoy',
    'Katzen/Inventario/Productos/a/margen_ganancia': 140,
  });
});

test('lo que la web lleva en ml o por contenido no se escribe con las piezas ni el precio de Eleventa', () => {
  const productos = {
    a: web('A', 500, { unidad_medida: 'ml', unidad_compra: 'frasco', contenido_por_unidad: 100, precio_venta: 116 }),
    b: web('B', 50, { unidad_medida: 'pieza', unidad_compra: 'caja', contenido_por_unidad: 10, precio_venta: 116 }),
    c: web('C', 9, { unidad_medida: 'frasco', unidad_compra: 'frasco', contenido_por_unidad: 1, precio_venta: 116 }),
  };
  const filas = [fila('A', 5), fila('B', 5), fila('C', 5)];
  const e = compararExistencias(filas, productos, {}, { incluirConMovimientos: true });
  assert.deepEqual(codigos(e.otraUnidad), ['A', 'B']);
  assert.deepEqual(codigos(e.cambios), ['C']);
  const importados = ['A', 'B', 'C'].map((pdvCodigo) => ({ pdvCodigo, precio_venta: 116 }));
  const p = compararPrecios(filas, importados, productos, {});
  assert.deepEqual(codigos(p.otraUnidad), ['A', 'B']);
  assert.deepEqual(codigos(p.cambios), ['C']);
});
