import {
  aplicarDescuento,
  montoSinDescuento,
  quitarDescuentos,
  totalDescuento,
  validarDescuento,
} from './descuento.util';
import { VisitaLinea } from './visitas.models';
import { ajustarCantidadLinea, sumLineas } from './visitas.util';

const linea = (p: Partial<VisitaLinea>): VisitaLinea =>
  ({ id: 'a', tipo: 'producto', descripcion: 'Croquetas', monto: 100, cantidad: 1, ...p }) as VisitaLinea;

describe('descuentos (spec 147)', () => {
  it('10% a todo el ticket: baja el monto y guarda motivo y autor', () => {
    const out = aplicarDescuento(
      [linea({}), linea({ id: 'b', monto: 50 })],
      { tipo: 'porcentaje', valor: 10, motivo: ' Cliente frecuente ' },
      { uid: 'u1', nombre: 'Ana' }
    );
    expect(out.map((l) => l.monto)).toEqual([90, 45]);
    expect(sumLineas(out)).toBe(135);
    expect(totalDescuento(out)).toBe(15);
    expect(out[0].descuentoMotivo).toBe('Cliente frecuente');
    expect(out[0].descuentoPorNombre).toBe('Ana');
    expect(montoSinDescuento(out[0])).toBe(100);
  });

  it('en pesos: el reparto suma exacto al centavo', () => {
    const tres = ['a', 'b', 'c'].map((id) => linea({ id, monto: 33.33 }));
    const out = aplicarDescuento(tres, { tipo: 'monto', valor: 10, motivo: 'Prueba' });
    expect(totalDescuento(out)).toBe(10);
    expect(sumLineas(out)).toBe(89.99);
  });

  it('a un renglón no toca los demás y otro descuento reemplaza al anterior', () => {
    const una = aplicarDescuento([linea({}), linea({ id: 'b' })], {
      tipo: 'monto',
      valor: 20,
      motivo: 'Caja golpeada',
      lineaId: 'b',
    });
    expect(una.map((l) => l.monto)).toEqual([100, 80]);
    const otra = aplicarDescuento(una, { tipo: 'porcentaje', valor: 50, motivo: 'Prueba' });
    expect(otra.map((l) => l.monto)).toEqual([50, 50]);
  });

  it('no toca lo devuelto', () => {
    const out = aplicarDescuento([linea({ fueDevuelto: true }), linea({ id: 'b' })], {
      tipo: 'porcentaje',
      valor: 10,
      motivo: 'Prueba',
    });
    expect(out[0].descuento).toBeUndefined();
    expect(out[0].monto).toBe(100);
  });

  it('quitar regresa al precio normal sin dejar campos vacíos', () => {
    const base = [linea({ costo: 60, aplicaIva: false, ganancia: 40, iva: 0 })];
    const con = aplicarDescuento(base, { tipo: 'monto', valor: 50, motivo: 'Prueba' });
    expect(con[0].ganancia).toBe(-10);
    const sin = quitarDescuentos(con);
    expect(sin).toEqual(base);
    expect('descuento' in sin[0]).toBeFalse();
  });

  it('valida cantidad, tope, ticket en cero y motivo', () => {
    const l = [linea({})];
    const v = (tipo: 'porcentaje' | 'monto', valor: number, motivo = 'Prueba') =>
      validarDescuento(l, { tipo, valor, motivo });
    expect(v('monto', 0)).toContain('de cuánto');
    expect(v('porcentaje', 101)).toContain('100');
    expect(v('monto', 101)).toContain('mayor que el precio');
    expect(v('porcentaje', 100)).toContain('$0');
    expect(v('monto', 10, ' ')).toContain('motivo');
    expect(v('monto', 10)).toBeNull();
    expect(validarDescuento([], { tipo: 'monto', valor: 1, motivo: 'Prueba' })).toContain('No hay nada');
  });

  it('al cambiar la cantidad, el % se conserva y los pesos se quedan fijos', () => {
    const pct = aplicarDescuento([linea({})], { tipo: 'porcentaje', valor: 10, motivo: 'Prueba' })[0];
    const dos = ajustarCantidadLinea(pct, 1)!;
    expect([dos.monto, dos.descuento]).toEqual([180, 20]);
    const fijo = aplicarDescuento([linea({})], { tipo: 'monto', valor: 15, motivo: 'Prueba' })[0];
    const dosFijo = ajustarCantidadLinea(fijo, 1)!;
    expect([dosFijo.monto, dosFijo.descuento]).toEqual([185, 15]);
    expect(ajustarCantidadLinea(dosFijo, -1)!.monto).toBe(85);
  });
});
