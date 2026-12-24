import { columnaDeBanio, tableroPeluqueria } from './banio-tablero.util';

describe('tableroPeluqueria (spec 138)', () => {
  const hoy = '2026-12-24';
  it('acomoda cada baño de hoy en su columna y deja fuera otros días y cancelados', () => {
    const filas = [
      { id: 'a', estado: 'programado', fecha_banio_iso: hoy, hora_orden: '12:00' },
      { id: 'b', estado: 'programado', fecha_banio_iso: hoy, hora_orden: '09:00' },
      { id: 'c', estado: 'en_proceso', fecha_banio_iso: hoy },
      { id: 'd', estado: 'completado', fecha_banio_iso: hoy },
      { id: 'e', estado: 'completado', fecha_banio_iso: hoy, visitaId: 'v1' },
      { id: 'f', estado: 'programado', fecha_banio_iso: '2026-12-25' },
      { id: 'g', estado: 'cancelado', fecha_banio_iso: hoy },
    ];
    const t = tableroPeluqueria(filas, hoy);
    expect(t.map((c) => c.filas.map((f) => f.id))).toEqual([['b', 'a'], ['c'], ['d'], ['e']]);
  });
  it('un baño pagado o ya en ticket cuenta como entregado aunque no esté completado', () => {
    expect(columnaDeBanio({ estado: 'en_proceso', pagado: true })).toBe('entregado');
    expect(columnaDeBanio({ estado: 'programado', cajaMovimientoId: 'x' })).toBe('entregado');
    expect(columnaDeBanio({})).toBe('por_llegar');
  });
});
