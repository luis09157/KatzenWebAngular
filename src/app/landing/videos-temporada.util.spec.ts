import { videosDeTemporada } from './videos-temporada.util';

describe('videosDeTemporada', () => {
  const ids = (fecha: Date) => videosDeTemporada(fecha).map((v) => v.id);

  it('muestra primero Navidad hasta el 25 de diciembre', () => {
    expect(ids(new Date(2026, 11, 25, 23, 59))).toEqual(['navidad-2026', 'feliz-2027']);
  });

  it('muestra primero Año Nuevo desde el 26 de diciembre', () => {
    expect(ids(new Date(2026, 11, 26))).toEqual(['feliz-2027', 'navidad-2026']);
  });

  it('se ve el Día de Reyes y se oculta al día siguiente', () => {
    expect(ids(new Date(2027, 0, 6, 23, 59)).length).toBe(2);
    expect(ids(new Date(2027, 0, 7))).toEqual([]);
  });
});
