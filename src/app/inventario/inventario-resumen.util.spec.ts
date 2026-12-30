import { Movimiento, Producto } from '../shared/inventario.models';
import {
  contarPorAtender,
  dineroEnInventario,
  inicioPeriodo,
  masUsados,
  movimientosDesde,
  movimientosEntre,
  periodoInforme,
  productosPorAtender,
  sinMoverse,
  textoCaducidad,
} from './inventario-resumen.util';

const HOY = new Date(2026, 11, 29, 12);
const prod = (x: Partial<Producto>): Producto =>
  ({
    id: 'x',
    nombre: 'X',
    categoria: 'medicamento',
    activo: true,
    stock_actual: 10,
    stock_minimo: 2,
    precio_compra: 10,
    precio_venta: 25,
    created_at: '2026-01-01T12:00:00Z',
    ...x,
  }) as Producto;
const mov = (x: Partial<Movimiento>): Movimiento =>
  ({ tipo: 'salida', producto_id: 'a', cantidad: 1, created_at: '2026-12-28T18:00:00Z', ...x }) as Movimiento;

describe('Resumen de Inventario (spec 151)', () => {
  it('por pedir: primero lo que se acabó; no repite en la campanita', () => {
    const lista = [
      prod({ id: 'poco', stock_actual: 1 }),
      prod({ id: 'cero', stock_actual: 0 }),
      prod({ id: 'bien' }),
      prod({ id: 'ambos', stock_actual: 2, fecha_caducidad: '2027-01-05' }),
      prod({ id: 'baja', stock_actual: 0, activo: false }),
    ];
    expect(productosPorAtender(lista, 'pedir', HOY).map((p) => p.id)).toEqual(['cero', 'poco', 'ambos']);
    expect(contarPorAtender(lista, HOY)).toBe(3);
  });

  it('caducidad: primero lo ya caducado, dicho en días', () => {
    const lista = [prod({ id: 'b', fecha_caducidad: '2027-01-08' }), prod({ id: 'a', fecha_caducidad: '2026-12-19' })];
    const r = productosPorAtender(lista, 'caduca', HOY);
    expect(r.map((p) => p.id)).toEqual(['a', 'b']);
    expect(r.map((p) => textoCaducidad(p, HOY))).toEqual(['Caducó hace 10 días', 'Caduca en 10 días']);
    expect(textoCaducidad(prod({ fecha_caducidad: '2026-12-29' }), HOY)).toBe('Caduca hoy');
  });

  it('dinero: la suma de las categorías es el total y avisa si falta el costo', () => {
    const d = dineroEnInventario([
      prod({ stock_actual: 4 }),
      prod({ categoria: 'alimento', stock_actual: 1, precio_compra: 0, precio_venta: 300 }),
      prod({ stock_actual: 0 }),
      prod({ stock_actual: 9, activo: false }),
    ]);
    expect([d.costo, d.venta, d.sinCosto]).toEqual([40, 400, 1]);
    expect(d.categorias.map((c) => [c.valor, c.productos, c.costo])).toEqual([
      ['medicamento', 1, 40],
      ['alimento', 1, 0],
    ]);
  });

  it('informes: respetan el periodo', () => {
    const movs = [
      mov({ cantidad: 6 }),
      mov({ cantidad: 50, created_at: '2026-10-01T18:00:00Z' }),
      mov({ tipo: 'entrada', producto_id: 'b' }),
    ];
    const recientes = movimientosDesde(movs, 30, HOY);
    expect(recientes.length).toBe(2);
    const usados = masUsados([prod({ id: 'a', stock_actual: 4 }), prod({ id: 'b' })], recientes, 30);
    expect(usados.map((u) => [u.producto.id, u.cantidad, u.alcanza])).toEqual([['a', 6, 20]]);
  });

  it('sin moverse: con existencias, sin salidas y sin los recién dados de alta', () => {
    const lista = [
      prod({ id: 'a' }),
      prod({ id: 'chico', stock_actual: 1 }),
      prod({ id: 'grande', stock_actual: 30 }),
      prod({ id: 'nuevo', created_at: '2026-12-28T12:00:00Z' }),
      prod({ id: 'cero', stock_actual: 0 }),
    ];
    expect(sinMoverse(lista, [mov({})], inicioPeriodo(30, HOY)).map((p) => p.id)).toEqual(['grande', 'chico']);
  });
});

describe('Informes: periodo (Todo, 1 año, Desde–Hasta)', () => {
  const hoy = new Date(2026, 11, 29);
  const mov = (created_at: string) => ({ created_at }) as Movimiento;
  const movs = [mov('2023-08-02T12:00:00'), mov('2025-06-30T23:00:00'), mov('2026-12-29T09:00:00')];

  it('«todo» arranca en el primer movimiento', () => {
    const p = periodoInforme('todo', movs, undefined, hoy);
    expect(movimientosEntre(movs, p.desde, p.hasta).length).toBe(3);
  });

  it('rango al revés y con el último día completo', () => {
    const p = periodoInforme('rango', movs, { desde: new Date(2025, 5, 30), hasta: new Date(2025, 5, 1) }, hoy);
    expect(p.dias).toBe(30);
    expect(movimientosEntre(movs, p.desde, p.hasta).length).toBe(1);
  });
});
