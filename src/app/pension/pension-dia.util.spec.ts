import {
  mensajeSalidaWhatsapp,
  montoAlEntregar,
  nocheDe,
  noches,
  sumarDias,
  textoLlegada,
  textoSalida,
  vistaPension,
  FilaPension,
} from './pension-dia.util';

describe('pension-dia.util (spec 144)', () => {
  const hoy = '2026-12-24';
  const filas: FilaPension[] = [
    { id: 'a', estado: 'activa', fecha_ingreso: '2026-12-22', fecha_salida_prevista: '2026-12-26', precio_total: 1200 },
    { id: 'b', estado: 'activa', fecha_ingreso: '2026-12-21', fecha_salida_prevista: hoy, precio_dia: 300, precio_total: 900 },
    { id: 'c', estado: 'activa', fecha_ingreso: '2026-12-20', fecha_salida_prevista: '2026-12-23', avisado_at: 1, precio_total: 900 },
    { id: 'd', estado: 'reservada', fecha_ingreso: hoy },
    { id: 'e', estado: 'reservada', fecha_ingreso: '2026-12-25' },
    { id: 'f', estado: 'reservada', fecha_ingreso: '2026-12-23' },
    { id: 'g', estado: 'reservada', fecha_ingreso: '2026-12-30' },
    { id: 'h', estado: 'finalizada', fecha_salida_real: '2026-12-23', precio_total: 500 },
    { id: 'i', estado: 'finalizada', fecha_salida_real: '2026-12-22', precio_total: 700, visitaId: 'v1' },
    { id: 'j', estado: 'cancelada', fecha_ingreso: hoy },
  ];

  it('acomoda hospedados, salen hoy (sin avisar primero), entran y próximas', () => {
    const v = vistaPension(filas, hoy);
    expect(v.hospedados.map((f) => f.id)).toEqual(['a']);
    expect(v.salenHoy.map((f) => f.id)).toEqual(['b', 'c']);
    expect(v.entran.map((f) => f.id)).toEqual(['f', 'd', 'e']);
    expect(v.proximas.map((f) => f.id)).toEqual(['g']);
    expect(v.porCobrar.map((f) => f.id)).toEqual(['h']);
  });

  it('números de arriba', () => {
    expect(vistaPension(filas, hoy).kpis).toEqual({
      hospedados: 3,
      salenHoy: 2,
      sinAvisar: 1,
      entranHoy: 2,
      entranManana: 1,
      porCobrar: 500,
    });
  });

  it('noche actual y avance', () => {
    expect(nocheDe(filas[0], hoy)).toEqual({ actual: 3, total: 4, avance: 50 });
    expect(nocheDe({ fecha_ingreso: hoy, fecha_salida_prevista: '2026-12-27' }, hoy)).toEqual({ actual: 1, total: 3, avance: 0 });
    expect(nocheDe({ fecha_ingreso: '2026-12-01', fecha_salida_prevista: '2026-12-03' }, hoy).actual).toBe(2);
  });

  it('monto al entregar usa noches reales × precio por día', () => {
    expect(montoAlEntregar(filas[1], hoy)).toBe(900);
    expect(montoAlEntregar({ ...filas[1], fecha_ingreso: '2026-12-20' }, hoy)).toBe(1200);
    expect(montoAlEntregar(filas[0], hoy)).toBe(1200);
  });

  it('fechas y textos', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(noches('2026-12-22', '2026-12-26')).toBe(4);
    expect(noches('2026-12-22')).toBe(1);
    expect(textoSalida(filas[1], hoy)).toBe('Sale hoy');
    expect(textoSalida(filas[2], hoy)).toBe('Debía salir ayer');
    expect(textoLlegada(filas[3], hoy)).toBe('Llega hoy');
    expect(textoLlegada(filas[4], hoy)).toBe('Llega mañana');
    expect(textoLlegada({ fecha_ingreso: '2026-12-21' }, hoy)).toBe('Debía llegar hace 3 días');
    expect(mensajeSalidaWhatsapp('Ana López', 'Bruno')).toContain('Hola Ana, Bruno ya puede regresar a casa hoy');
  });
});
