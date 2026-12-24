import {
  avanceMesa,
  haceCuanto,
  iniciales,
  mensajeListoWhatsapp,
  minutosEnMesa,
  terminaAprox,
  vistaMesas,
  FilaMesa,
} from './banio-mesas.util';

describe('banio-mesas.util (spec 143)', () => {
  const hoy = '2026-12-24';
  const ahora = new Date(2026, 11, 24, 11, 0, 0);
  const inicio = (h: number, m: number) => new Date(2026, 11, 24, h, m).toISOString();

  const filas: FilaMesa[] = [
    { id: 'a', fecha_banio_iso: hoy, estado: 'en_proceso', peluquero_id: 'p1', peluquero: 'Paola Ruiz', hora_orden: '10:00', tiempo_inicio: inicio(10, 30), duracion_estimada: 60, precio_total: 380 },
    { id: 'b', fecha_banio_iso: hoy, estado: 'programado', peluquero_id: 'p1', peluquero: 'Paola Ruiz', hora_orden: '13:00', precio_total: 200 },
    { id: 'c', fecha_banio_iso: hoy, estado: 'programado', peluquero_id: 'p1', peluquero: 'Paola Ruiz', hora_orden: '12:00', llegada_at: 1, precio_total: 250 },
    { id: 'd', fecha_banio_iso: hoy, estado: 'programado', peluquero: 'Mónica', hora_orden: '12:30', precio_total: 150 },
    { id: 'e', fecha_banio_iso: hoy, estado: 'programado', peluquero: 'N/P', hora_orden: '16:00', precio_total: 300 },
    { id: 'f', fecha_banio_iso: hoy, estado: 'completado', peluquero_id: 'p1', hora_orden: '09:00', precio_total: 220 },
    { id: 'g', fecha_banio_iso: hoy, estado: 'completado', peluquero_id: 'p1', hora_orden: '08:00', avisado_at: 5, precio_total: 350 },
    { id: 'h', fecha_banio_iso: hoy, estado: 'completado', pagado: true, peluquero_id: 'p1', hora_orden: '08:30', precio_total: 310 },
    { id: 'i', fecha_banio_iso: hoy, estado: 'cancelado', peluquero_id: 'p1', precio_total: 999 },
    { id: 'j', fecha_banio_iso: '2026-12-25', estado: 'programado', peluquero_id: 'p1', precio_total: 999 },
  ];

  it('agrupa por peluquera: en la mesa y quién sigue (los que ya llegaron primero)', () => {
    const v = vistaMesas(filas, hoy, ahora);
    expect(v.mesas.map((m) => m.nombre)).toEqual(['Mónica', 'Paola Ruiz']);
    const paola = v.mesas[1];
    expect(paola.enMesa.map((f) => f.id)).toEqual(['a']);
    expect(paola.sigue.map((f) => f.id)).toEqual(['c', 'b']);
    expect(paola.iniciales).toBe('PR');
    expect(paola.total).toBe(6); // a, b, c, f, g, h
  });

  it('separa lo listo para entregar (sin avisar primero), sin peluquera y entregados', () => {
    const v = vistaMesas(filas, hoy, ahora);
    expect(v.paraEntregar.map((f) => f.id)).toEqual(['f', 'g']);
    expect(v.sinPeluquera.map((f) => f.id)).toEqual(['e']);
    expect(v.entregados.map((f) => f.id)).toEqual(['h']);
  });

  it('ignora cancelados y otros días; calcula los números de arriba', () => {
    const v = vistaMesas(filas, hoy, ahora);
    expect(v.kpis).toEqual({ enMesa: 1, esperando: 1, paraEntregar: 2, sinAvisar: 1, cobrado: 310, agendado: 2160 });
  });

  it('libreA suma lo que falta de la mesa y la cola', () => {
    const v = vistaMesas(filas, hoy, ahora);
    // a termina 11:30; luego c (60) y b (60) → 13:30
    expect(v.mesas[1].libreA).toBe('1:30 PM');
  });

  it('tiempo en la mesa, avance y hora en que termina', () => {
    const f = filas[0];
    expect(minutosEnMesa(f, ahora)).toBe(30);
    expect(avanceMesa(f, ahora)).toBe(50);
    expect(terminaAprox(f, ahora)).toBe('11:30 AM');
    expect(minutosEnMesa({}, ahora)).toBe(0);
    expect(terminaAprox({}, ahora)).toBeNull();
    expect(avanceMesa({ tiempo_inicio: inicio(8, 0), duracion_estimada: 30 }, ahora)).toBe(100);
  });

  it('textos de apoyo', () => {
    expect(iniciales('Mónica')).toBe('M');
    expect(iniciales('')).toBe('?');
    expect(mensajeListoWhatsapp('Ana López', 'Simba')).toContain('Hola Ana, el baño de Simba ya terminó');
    expect(haceCuanto(ahora.getTime() - 25 * 60000, ahora)).toBe('hace 25 min');
    expect(haceCuanto(ahora.getTime() - 70 * 60000, ahora)).toBe('hace 1 h 10 min');
    expect(haceCuanto(undefined, ahora)).toBe('');
  });
});
