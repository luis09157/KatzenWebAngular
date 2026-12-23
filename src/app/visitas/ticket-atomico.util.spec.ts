import {
  agregarLineaAlTicket,
  apartarTicketDelDia,
  armarCobroAtomico,
  armarDevolucionAtomica,
  errorTicketGuardado,
  fueTicketGuardado,
  MovimientoArmado,
} from './ticket-atomico.util';
import { VisitaLinea } from './visitas.models';

const AHORA = '2026-11-17T18:00:00.000Z';
const linea = (id: string, monto: number, extra: Partial<VisitaLinea> = {}): VisitaLinea =>
  ({ id, descripcion: `Línea ${id}`, monto, categoria: 'otro', ...extra }) as VisitaLinea;
const mov = (id: string, monto: number, tipo: 'ingreso' | 'egreso' = 'ingreso'): MovimientoArmado =>
  ({
    id,
    row: {
      id,
      tipo,
      monto,
      metodoPago: 'efectivo',
      ivaDeclarado: false,
      concepto: 'x',
      fecha: '2026-11-17',
      activo: true,
    },
  }) as MovimientoArmado;

describe('ticket-atomico (spec 123)', () => {
  describe('armarCobroAtomico', () => {
    const visita = {
      lineas: [linea('a', 300), linea('b', 200)],
      pagado: 0,
      saldo: 500,
      estado: 'abierta' as const,
      cajaMovimientoIds: [],
    };

    it('caja y ticket van en la misma escritura; pago completo cierra el ticket', () => {
      const r = armarCobroAtomico('v1', visita, [mov('m1', 300), mov('m2', 200)], AHORA);
      expect(r.updates['Katzen/Caja/Movimientos/m1']).toBeTruthy();
      expect(r.updates['Katzen/Caja/Movimientos/m2']).toBeTruthy();
      expect(r.updates['Katzen/Visitas/v1/pagado']).toBe(500);
      expect(r.updates['Katzen/Visitas/v1/saldo']).toBe(0);
      expect(r.updates['Katzen/Visitas/v1/estado']).toBe('cerrada');
      expect(r.updates['Katzen/Visitas/v1/cajaMovimientoIds']).toEqual(['m1', 'm2']);
      expect(r.estado).toBe('cerrada');
    });

    it('pago parcial deja saldo y acumula ids previos', () => {
      const r = armarCobroAtomico(
        'v1',
        { ...visita, pagado: 100, saldo: 400, estado: 'parcial', cajaMovimientoIds: ['m0'] },
        [mov('m1', 150)],
        AHORA
      );
      expect(r.pagado).toBe(250);
      expect(r.saldo).toBe(250);
      expect(r.estado).toBe('parcial');
      expect(r.movIds).toEqual(['m0', 'm1']);
    });

    it('no deja cobrar más que el saldo, ni en $0, ni un ticket cerrado o cancelado', () => {
      expect(() => armarCobroAtomico('v1', visita, [mov('m1', 600)], AHORA)).toThrowError(/saldo pendiente/);
      expect(() => armarCobroAtomico('v1', visita, [], AHORA)).toThrowError(/mayor a 0/);
      expect(() => armarCobroAtomico('v1', { ...visita, estado: 'cerrada' }, [mov('m1', 10)], AHORA)).toThrowError(
        /no admite/
      );
      expect(() => armarCobroAtomico('v1', { ...visita, estado: 'cancelada' }, [mov('m1', 10)], AHORA)).toThrowError(
        /no admite/
      );
    });

    it('tolera redondeo de centavos', () => {
      expect(() => armarCobroAtomico('v1', { ...visita, saldo: 99.99 }, [mov('m1', 100)], AHORA)).not.toThrow();
    });
  });

  describe('armarDevolucionAtomica', () => {
    it('egreso de caja + línea marcada + pagado menor, todo junto', () => {
      const v = {
        lineas: [linea('a', 300), linea('b', 200)],
        pagado: 500,
        saldo: 0,
        estado: 'cerrada' as const,
        cajaMovimientoIds: ['m1'],
      };
      const r = armarDevolucionAtomica('v1', v, ['b'], mov('e1', 200, 'egreso'), AHORA);
      expect(r.updates['Katzen/Caja/Movimientos/e1']).toBeTruthy();
      const lineas = r.updates['Katzen/Visitas/v1/lineas'] as VisitaLinea[];
      expect(lineas.find((l) => l.id === 'b')?.fueDevuelto).toBeTrue();
      expect(lineas.find((l) => l.id === 'a')?.fueDevuelto).toBeFalsy();
      expect(r.updates['Katzen/Visitas/v1/pagado']).toBe(300);
      expect(r.updates['Katzen/Visitas/v1/cajaMovimientoIds']).toEqual(['m1', 'e1']);
    });

    it('no permite devolver en un ticket cancelado', () => {
      const v = {
        lineas: [linea('a', 300)],
        pagado: 300,
        saldo: 0,
        estado: 'cancelada' as const,
        cajaMovimientoIds: [],
      };
      expect(() => armarDevolucionAtomica('v1', v, ['a'], mov('e1', 300, 'egreso'), AHORA)).toThrowError(/cancelada/);
    });
  });

  describe('agregarLineaAlTicket', () => {
    it('agrega sobre lo que hay en el servidor (no pierde la línea que agregó otra persona)', () => {
      const servidor = {
        lineas: [linea('a', 300), linea('deOtro', 150)],
        pagado: 0,
        estado: 'abierta',
        cliente_id: 'c1',
      };
      const r = agregarLineaAlTicket(servidor, linea('nuevo', 50), AHORA)!;
      expect((r['lineas'] as VisitaLinea[]).map((l) => l.id)).toEqual(['a', 'deOtro', 'nuevo']);
      expect(r['total']).toBe(500);
      expect(r['saldo']).toBe(500);
      expect(r['cliente_id']).toBe('c1');
    });

    it('reabre un ticket cerrado si se agrega algo con precio', () => {
      const r = agregarLineaAlTicket(
        { lineas: [linea('a', 100)], pagado: 100, estado: 'cerrada' },
        linea('b', 50),
        AHORA
      )!;
      expect(r['estado']).toBe('parcial');
      expect(r['saldo']).toBe(50);
    });

    it('respeta un ticket cancelado y acepta líneas guardadas como objeto', () => {
      const r = agregarLineaAlTicket(
        { lineas: { 0: linea('a', 100) }, pagado: 0, estado: 'cancelada' },
        linea('b', 50),
        AHORA
      )!;
      expect(r['estado']).toBe('cancelada');
      expect((r['lineas'] as VisitaLinea[]).length).toBe(2);
    });

    it('sin dato local (null) devuelve null para que Firebase reintente', () => {
      expect(agregarLineaAlTicket(null, linea('b', 50), AHORA)).toBeNull();
    });
  });

  it('marca de «ticket ya guardado»', () => {
    expect(fueTicketGuardado(errorTicketGuardado(new Error('x')))).toBeTrue();
    expect(fueTicketGuardado(new Error('x'))).toBeFalse();
    expect(fueTicketGuardado(null)).toBeFalse();
  });

  describe('apartarTicketDelDia (spec 124)', () => {
    it('aparta si está libre', () => {
      expect(apartarTicketDelDia(null, null, 'nuevo')).toBe('nuevo');
    });
    it('reemplaza el apartado viejo (ticket ya cerrado) que se leyó antes', () => {
      expect(apartarTicketDelDia('viejo', 'viejo', 'nuevo')).toBe('nuevo');
    });
    it('si otra persona lo apartó primero, no lo pisa', () => {
      expect(apartarTicketDelDia('deOtro', null, 'nuevo')).toBeUndefined();
      expect(apartarTicketDelDia('deOtro', 'viejo', 'nuevo')).toBeUndefined();
    });
  });
});
