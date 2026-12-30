import { MovimientoAnalitico, calcularAnaliticas, rangoAnterior, servicioDeLinea } from './analiticas.util';

const mov = (p: Partial<MovimientoAnalitico>): MovimientoAnalitico => ({
  tipo: 'ingreso',
  monto: 100,
  metodoPago: 'efectivo',
  ivaDeclarado: false,
  concepto: 'x',
  fecha: '2026-12-10',
  activo: true,
  createdAt: '',
  ...p,
});
const DICIEMBRE = { desde: '2026-12-01', hasta: '2026-12-31' };

describe('analíticas de Finanzas (spec 160)', () => {
  it('clasifica renglones de Eleventa por nombre', () => {
    expect(servicioDeLinea('1-Baño')).toBe('banio');
    expect(servicioDeLinea('bAÑO')).toBe('banio');
    expect(servicioDeLinea('Pensión Selina')).toBe('pension');
    expect(servicioDeLinea('Vacuna Rabia')).toBe('clinica');
    expect(servicioDeLinea('DOm')).toBe('domicilio');
    expect(servicioDeLinea('Shampoo 2 en 1')).toBe('producto');
    expect(servicioDeLinea('Nupec 2kg')).toBe('producto');
  });

  it('no cuenta como ganancia lo vendido sin costo', () => {
    const d = calcularAnaliticas(
      [mov({ monto: 300, costoAsociado: 0 }), mov({ monto: 500, costoAsociado: 200 })],
      'mes',
      DICIEMBRE,
      '2026-12-29'
    );
    expect(d.costo).toEqual({ vendido: 500, costo: 200, dejo: 300, margenPct: 60, sinCosto: 300 });
  });

  it('cuenta baños y pensiones por renglón y reparte el ticket', () => {
    const d = calcularAnaliticas(
      [
        mov({
          monto: 900,
          lineas: [
            { nombre: '1-Baño', cantidad: 3.5, precio: 100 },
            { nombre: 'Corte De Uñas', cantidad: 0.5, precio: 100 },
            { nombre: 'Pension Perro Chico', cantidad: 2, precio: 250 },
          ],
        }),
      ],
      'mes',
      DICIEMBRE,
      '2026-12-29'
    );
    expect([d.banios, d.pensiones, d.diasPension]).toEqual([1, 1, 2]);
    expect(d.servicios.map((s) => [s.clave, s.total])).toEqual([
      ['pension', 500],
      ['banio', 400],
    ]);
  });

  it('separa gastos, ignora borrados y compara los mismos días del mes anterior', () => {
    const d = calcularAnaliticas(
      [
        mov({ monto: 1000, fecha: '2026-11-01' }),
        mov({ monto: 999, fecha: '2026-11-30' }),
        mov({ monto: 1500 }),
        mov({ tipo: 'egreso', monto: 400 }),
        mov({ monto: 9999, activo: false }),
      ],
      'mes',
      DICIEMBRE,
      '2026-12-29'
    );
    expect([d.entro, d.gastos, d.quedo]).toEqual([1500, 400, 1100]);
    expect(d.anterior?.entro).toBe(1000);
    expect(d.anterior?.cambioEntro).toBe(50);
    expect(d.dias.length).toBe(29);
    expect(d.meses.map((m) => m.clave)).toEqual(['2026-11', '2026-12']);
  });

  it('no compara contra un periodo que el historial no cubre completo', () => {
    const d = calcularAnaliticas([mov({ fecha: '2026-11-20' }), mov({})], 'mes', DICIEMBRE, '2026-12-29');
    expect(d.anterior).toBeNull();
  });

  it('arma el periodo anterior de un mes cerrado y de una semana', () => {
    expect(rangoAnterior('mes', { desde: '2026-03-01', hasta: '2026-03-31' }, '2026-12-29')).toEqual({
      desde: '2026-02-01',
      hasta: '2026-02-28',
      etiqueta: 'febrero',
    });
    expect(rangoAnterior('semana', { desde: '2026-12-28', hasta: '2027-01-03' }, '2026-12-29').hasta).toBe(
      '2026-12-22'
    );
  });
});

describe('Analíticas de año y rango', () => {
  const mov = (fecha: string, monto: number) =>
    ({ tipo: 'ingreso', monto, fecha, metodoPago: 'efectivo', activo: true }) as any;
  const movs = [mov('2024-03-01', 100), mov('2025-03-01', 200), mov('2025-07-10', 300)];

  it('el año muestra sus meses y se compara con el anterior', () => {
    const d = calcularAnaliticas(movs, 'anio', { desde: '2025-01-01', hasta: '2025-12-31' }, '2026-12-29');
    expect(d.entro).toBe(500);
    expect(d.meses.map((m) => m.clave)[0]).toBe('2025-03');
    expect(d.meses.length).toBe(10);
  });

  it('un rango se compara contra los mismos días anteriores', () => {
    expect(rangoAnterior('rango', { desde: '2025-03-01', hasta: '2025-03-10' }, '2026-12-29').desde).toBe('2025-02-19');
  });
});
