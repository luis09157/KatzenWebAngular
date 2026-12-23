import {
  calcularCorteCaja,
  descuentosDelCorte,
  efectivoEnCaja,
  puedeAnularCorte,
  resumenDelCorte,
  sumarEfectivo,
  ticketsDelCorte,
} from './caja-corte.util';
import { CajaCorte, CajaEfectivo, CajaMovimiento } from './caja.models';
import { documentoCorte80, seccionesCorte, textoDiferencia } from './corte-impreso.util';
import { Visita } from '../visitas/visitas.models';

const HOY = '2026-12-23';
const mov = (p: Partial<CajaMovimiento>) =>
  ({ tipo: 'ingreso', metodoPago: 'efectivo', fecha: HOY, activo: true, monto: 0, ...p }) as CajaMovimiento;
const ef = (p: Partial<CajaEfectivo>) =>
  ({ tipo: 'retiro', fecha: HOY, activo: true, monto: 0, motivo: 'x', ...p }) as CajaEfectivo;
const corte = (p: Partial<CajaCorte>) =>
  ({ id: 'c1', fecha: HOY, activo: true, createdAt: `${HOY}T20:00:00.000Z`, efectivoContado: 0, ...p }) as CajaCorte;

describe('corte completo (spec 147)', () => {
  const movs = [
    mov({ id: 'm1', monto: 100, visitaId: 'v1' }),
    mov({ id: 'm2', monto: 50, visitaId: 'v1', metodoPago: 'tarjeta' }),
    mov({ id: 'm3', monto: 80, visitaId: 'v2', metodoPago: 'transferencia' }),
    mov({ id: 'm4', monto: 20, visitaId: 'v2', tipo: 'egreso', metodoPago: 'tarjeta' }),
    mov({ id: 'm5', monto: 30, tipo: 'egreso' }),
    mov({ id: 'm6', monto: 999, activo: false }),
  ];

  it('resume por método, tickets, devoluciones y gastos', () => {
    const r = resumenDelCorte(movs);
    expect(r.efectivo).toEqual({ cobrado: 100, esperado: 70 });
    expect(r.tarjeta).toEqual({ cobrado: 50, esperado: 30 });
    expect(r.transferencia).toEqual({ cobrado: 80, esperado: 80 });
    expect([r.totalCobrado, r.tickets, r.devoluciones, r.gastos]).toEqual([230, 2, 20, 30]);
    expect(ticketsDelCorte(movs)).toEqual(['v1', 'v2']);
  });

  it('entradas y retiros mueven lo esperado', () => {
    const s = sumarEfectivo([ef({ monto: 200 }), ef({ tipo: 'entrada', monto: 50 }), ef({ monto: 9, activo: false })]);
    expect(s).toEqual({ entradas: 50, salidas: 200 });
    const r = calcularCorteCaja({
      fondoInicial: 500,
      ingresosEfectivo: 100,
      egresosEfectivo: 30,
      entradasEfectivo: s.entradas,
      salidasEfectivo: s.salidas,
      efectivoContado: 420,
    });
    expect(r.esperado).toBe(420);
    expect(r.cuadrado).toBeTrue();
  });

  it('lo que hay en caja parte de lo que dejó el último corte', () => {
    const base = {
      movimientos: [mov({ monto: 40, createdAt: `${HOY}T21:00:00.000Z` })],
      efectivo: [
        ef({ monto: 10, createdAt: `${HOY}T21:30:00.000Z` }),
        ef({ monto: 500, createdAt: `${HOY}T10:00:00.000Z` }),
      ],
      fecha: HOY,
    };
    expect(efectivoEnCaja({ ...base, cortes: [corte({ fondoSiguiente: 300 })] })).toBe(330);
  });

  it('un ticket pagado en partes cuenta su descuento solo en el corte del primer pago', () => {
    const v = { lineas: [{ descuento: 25, monto: 75 }], cajaMovimientoIds: ['m1', 'm9'] } as unknown as Visita;
    expect(descuentosDelCorte([v, null], [mov({ id: 'm1' })])).toBe(25);
    expect(descuentosDelCorte([v], [mov({ id: 'm9' })])).toBe(0);
  });

  it('solo se anula el último corte y el mismo día', () => {
    const a = corte({});
    const b = corte({ id: 'c2', createdAt: `${HOY}T22:00:00.000Z` });
    expect(puedeAnularCorte(a, [a, b], HOY)).toBeFalse();
    expect(puedeAnularCorte(b, [a, b], HOY)).toBeTrue();
    expect(puedeAnularCorte(b, [a, b], '2026-12-24')).toBeFalse();
  });

  it('texto de la diferencia', () => {
    expect(textoDiferencia(0)).toBe('Cuadra');
    expect(textoDiferencia(5)).toContain('Sobran');
    expect(textoDiferencia(-5)).toContain('Faltan');
  });

  it('un corte viejo solo enseña el efectivo; el papel escapa el texto escrito a mano', () => {
    const viejo = corte({ fondoInicial: 1, ingresosEfectivo: 2, egresosEfectivo: 0, esperado: 3, diferencia: -3 });
    expect(seccionesCorte(viejo).map((s) => s.titulo)).toEqual(['Efectivo en caja']);
    const nuevo = { ...viejo, totalCobrado: 9, contadoTarjeta: 0, contadoTransferencia: 1, notas: '<b>hola</b>' };
    expect(seccionesCorte(nuevo).length).toBe(4);
    const html = documentoCorte80(nuevo);
    expect(html).toContain('&lt;b&gt;hola');
    expect(html).not.toContain('<b>hola');
  });
});
