import { fechaLargaHoy, inicialDe, resumenDelDia } from './hoy-encabezado.util';

describe('Hoy: encabezado (spec 135)', () => {
  it('fecha larga en español', () => {
    expect(fechaLargaHoy(new Date(2026, 11, 23))).toBe('Miércoles 23 de diciembre');
    expect(fechaLargaHoy(new Date(2027, 0, 3))).toBe('Domingo 3 de enero');
  });
  it('resumen del día', () => {
    expect(resumenDelDia(6, 3)).toBe('Hay 6 pendientes para hoy y 3 por cobrar.');
    expect(resumenDelDia(1, 0)).toBe('Hay 1 pendiente para hoy.');
    expect(resumenDelDia(0, 1)).toBe('Hay 1 por cobrar.');
    expect(resumenDelDia(0, 0)).toContain('Todo al día');
  });
  it('inicial', () => {
    expect(inicialDe('luna')).toBe('L');
    expect(inicialDe('')).toBe('?');
    expect(inicialDe(null)).toBe('?');
  });
});
