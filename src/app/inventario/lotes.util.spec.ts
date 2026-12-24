import { LoteProducto, caducidadMasProxima, consumirFefo, fechaCaducidadIso, ordenFefo } from './lotes.util';

const lote = (id: string, cad: string, actual: number, ingreso = '2026-12-01'): LoteProducto => ({
  id,
  producto_id: 'p1',
  numero_lote: 'L-' + id,
  fecha_caducidad: cad,
  cantidad_inicial: actual,
  cantidad_actual: actual,
  fecha_ingreso: ingreso,
  activo: true,
});

describe('lotes FEFO (spec 139)', () => {
  it('ordena por caducidad; sin fecha y agotados quedan fuera o al final', () => {
    const orden = ordenFefo([lote('a', '2027-12-01', 5), lote('b', '', 5), lote('c', '2027-03-01', 5), lote('d', '2027-01-01', 0)]);
    expect(orden.map((l) => l.id)).toEqual(['c', 'a', 'b']);
  });

  it('la caducidad más próxima es la del lote con existencia que vence antes', () => {
    expect(caducidadMasProxima([lote('a', '2027-12-01', 5), lote('c', '2027-03-01', 2)])).toEqual({ fecha: '2027-03-01', lote: 'L-c' });
    expect(caducidadMasProxima([lote('b', '', 5)])).toEqual({ fecha: '', lote: '' });
  });

  it('una salida toma primero del lote que caduca antes y reparte con decimales', () => {
    const r = consumirFefo([lote('a', '2027-12-01', 100), lote('c', '2027-03-01', 2.5)], 4);
    expect(r.cambios).toEqual([
      { id: 'c', cantidad_actual: 0, tomado: 2.5 },
      { id: 'a', cantidad_actual: 98.5, tomado: 1.5 },
    ]);
    expect(r.sinLote).toBe(0);
  });

  it('lo que no alcanza con lotes queda como «sin lote» (existencias antiguas)', () => {
    expect(consumirFefo([lote('a', '2027-12-01', 1)], 3).sinLote).toBe(2);
  });

  it('entiende fechas ISO, dd/mm/aaaa y Date', () => {
    expect(fechaCaducidadIso('2027-03-01T00:00:00Z')).toBe('2027-03-01');
    expect(fechaCaducidadIso('1/3/2027')).toBe('2027-03-01');
    expect(fechaCaducidadIso(new Date(2027, 2, 1))).toBe('2027-03-01');
    expect(fechaCaducidadIso('')).toBe('');
  });
});
