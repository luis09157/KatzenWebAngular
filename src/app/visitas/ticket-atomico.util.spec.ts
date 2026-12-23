import {
  agregarLineaAlTicket,
  apartarTicketDelDia,
  cobrarEnTicket,
  devolverEnTicket,
  errorTicketGuardado,
  fueTicketGuardado,
  guardarEnTicket,
  MENSAJE_COBRO_DE_OTRO,
  MENSAJE_YA_DEVUELTO,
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
  describe('cobrarEnTicket (spec 132)', () => {
    const raw = { lineas: [linea('a', 300), linea('b', 200)], pagado: 0, estado: 'abierta', activo: true };
    const visto = { pagado: 0, movimientos: 0 };

    it('pago mixto completo cierra el ticket y deja apuntados los ingresos de caja', () => {
      const t = cobrarEnTicket(raw, visto, [mov('m1', 300), mov('m2', 200)], AHORA).ticket!;
      expect(t).toEqual(jasmine.objectContaining({ pagado: 500, saldo: 0, estado: 'cerrada' }));
      expect(t['cajaMovimientoIds']).toEqual(['m1', 'm2']);
      expect(Object.keys((t['pendientesDeGuardar'] as any).caja)).toEqual(['m1', 'm2']);
    });

    it('pago parcial deja saldo y conserva el orden: el primer pago sigue primero', () => {
      const t = cobrarEnTicket(
        { ...raw, pagado: 100, estado: 'parcial', cajaMovimientoIds: ['z0'] },
        { pagado: 100, movimientos: 1 },
        [mov('a1', 150)],
        AHORA
      ).ticket!;
      expect(t).toEqual(jasmine.objectContaining({ pagado: 250, saldo: 250, estado: 'parcial' }));
      expect(t['cajaMovimientoIds']).toEqual(['z0', 'a1']);
    });

    it('si otro equipo ya cobró, no cobra y lo dice', () => {
      const pagado = { ...raw, pagado: 500, estado: 'cerrada', cajaMovimientoIds: ['m0'] };
      expect(cobrarEnTicket(pagado, visto, [mov('m1', 500)], AHORA).error).toBe(MENSAJE_COBRO_DE_OTRO);
    });

    it('no deja cobrar más que el saldo, ni en $0, ni un ticket cerrado o borrado', () => {
      expect(cobrarEnTicket(raw, visto, [mov('m1', 600)], AHORA).error).toMatch(/saldo pendiente/);
      expect(cobrarEnTicket(raw, visto, [], AHORA).error).toMatch(/mayor a 0/);
      const cerrada = { ...raw, pagado: 500 };
      expect(cobrarEnTicket(cerrada, { pagado: 500, movimientos: 0 }, [mov('m1', 1)], AHORA).error).toMatch(
        /no admite/
      );
      expect(cobrarEnTicket({ ...raw, activo: false }, visto, [mov('m1', 10)], AHORA).error).toMatch(/se borró/);
    });

    it('tolera redondeo de centavos', () => {
      const r = { ...raw, lineas: [linea('a', 99.99)] };
      expect(cobrarEnTicket(r, visto, [mov('m1', 100)], AHORA).error).toBeUndefined();
    });
  });

  describe('devolverEnTicket (spec 132)', () => {
    const raw = {
      lineas: [linea('a', 300), linea('b', 200)],
      pagado: 500,
      estado: 'cerrada',
      cajaMovimientoIds: ['m1'],
    };

    it('marca la línea, baja lo pagado y apunta el egreso al final', () => {
      const t = devolverEnTicket(raw, ['b'], mov('e1', 200, 'egreso'), {}, AHORA).ticket!;
      const lineas = t['lineas'] as VisitaLinea[];
      expect(lineas.map((l) => !!l.fueDevuelto)).toEqual([false, true]);
      expect(t['pagado']).toBe(300);
      expect(t['cajaMovimientoIds']).toEqual(['m1', 'e1']);
      expect((t['pendientesDeGuardar'] as any).caja.e1.tipo).toBe('egreso');
    });

    it('no devuelve dos veces la misma línea ni en un ticket borrado', () => {
      const ya = { ...raw, lineas: [linea('a', 300), linea('b', 200, { fueDevuelto: true })] };
      expect(devolverEnTicket(ya, ['b'], mov('e1', 200, 'egreso'), {}, AHORA).error).toBe(MENSAJE_YA_DEVUELTO);
      const borrado = { ...raw, estado: 'cancelada' };
      expect(devolverEnTicket(borrado, ['b'], mov('e1', 200, 'egreso'), {}, AHORA).error).toMatch(/se borró/);
    });
  });

  describe('guardarEnTicket (spec 132)', () => {
    const raw = { lineas: [linea('a', 300)], pagado: 300, estado: 'cerrada', cajaMovimientoIds: ['m1'] };

    it('guardar desde una pantalla vieja no borra el cobro ni la devolución de otro equipo', () => {
      const t = guardarEnTicket(raw, { lineas: [linea('a', 300)], notas: 'x' }, AHORA).ticket!;
      expect(t).toEqual(jasmine.objectContaining({ pagado: 300, estado: 'cerrada', notas: 'x' }));
      const devuelto = { ...raw, pagado: 0, lineas: [linea('a', 300, { fueDevuelto: true, devueltaEn: AHORA })] };
      const l = guardarEnTicket(devuelto, { lineas: [linea('a', 300)] }, AHORA).ticket!['lineas'] as VisitaLinea[];
      expect(l[0].fueDevuelto).toBeTrue();
    });

    it('no deja el ticket por debajo de lo ya pagado ni revive uno borrado', () => {
      expect(guardarEnTicket(raw, { lineas: [linea('a', 50)] }, AHORA).error).toBe(MENSAJE_COBRO_DE_OTRO);
      expect(guardarEnTicket({ ...raw, estado: 'cancelada' }, { lineas: [linea('a', 300)] }, AHORA).error).toMatch(
        /se borró/
      );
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
