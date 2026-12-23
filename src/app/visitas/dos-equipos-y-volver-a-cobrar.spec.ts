import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { RtdbMemoria } from '../core/testing/rtdb-memoria';
import { CurrentStaffService } from '../core/services/current-staff.service';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { ClientesService } from '../clientes/clientes.service';
import { CajaService } from '../finanzas/caja.service';
import { CajaMovimientoFormData } from '../finanzas/caja.models';
import { VisitasService } from './visitas.service';

const linea = (id: string, monto: number, extra: object = {}) => ({
  id,
  descripcion: id,
  monto,
  categoria: 'otro',
  ...extra,
});

const ticket = (lineas: any[], extra: object = {}) => {
  const total = lineas.reduce((s, l) => s + l.monto, 0);
  return {
    cliente_id: 'c1',
    fecha: '2026-12-23',
    estado: 'abierta',
    lineas,
    total,
    pagado: 0,
    saldo: total,
    activo: true,
    ...extra,
  };
};

const pago = (monto: number, metodoPago = 'efectivo') =>
  ({
    tipo: 'ingreso',
    concepto: 'x',
    monto,
    metodoPago,
    ivaDeclarado: false,
    fecha: '2026-12-23',
    categoria: 'otro',
  }) as CajaMovimientoFormData;

function preparar(katzen: Record<string, unknown>) {
  const db = new RtdbMemoria({ Katzen: { Cliente: { c1: { nombre: 'Ana' } }, ...katzen } });
  let n = 0;
  TestBed.configureTestingModule({
    providers: [
      { provide: AngularFireDatabase, useValue: db.angularFire() },
      { provide: CurrentStaffService, useValue: { getStaffId: async () => 'staff', getStaffLabel: async () => 'S' } },
      { provide: AuthProfileService, useValue: {} },
      { provide: ClientesService, useValue: { actualizarCliente: async () => undefined } },
      {
        provide: CajaService,
        useValue: {
          armarMovimiento: async (row: object) => {
            const id = `caja-${++n}`;
            return { id, row: JSON.parse(JSON.stringify({ ...row, id })) };
          },
          asegurarTurnoDelDia: async () => undefined,
        },
      },
    ],
  });
  const caja = () => Object.values((db.leer('Katzen/Caja/Movimientos') || {}) as Record<string, any>);
  return { db, caja, service: TestBed.inject(VisitasService) };
}

const motivos = (r: PromiseSettledResult<unknown>[]) =>
  r.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason.message));

describe('Dos equipos sobre el mismo ticket (spec 132)', () => {
  it('cobran lo mismo a la vez: un ingreso y un aviso', async () => {
    const { db, caja, service } = preparar({ Visitas: { v1: ticket([linea('a', 100)]) } });
    const r = await Promise.allSettled([
      service.registrarCobro('v1', [pago(100)]),
      service.registrarCobro('v1', [pago(100)]),
    ]);
    expect(motivos(r)).toEqual([jasmine.stringMatching(/Otro equipo/)]);
    expect(caja().length).toBe(1);
    expect(db.leer('Katzen/Visitas/v1')).toEqual(
      jasmine.objectContaining({ pagado: 100, saldo: 0, estado: 'cerrada' })
    );
  });

  it('devuelven lo mismo a la vez: un egreso y el producto regresa una vez', async () => {
    const { db, caja, service } = preparar({
      Visitas: {
        v1: ticket(
          [
            linea('a', 80, {
              categoria: 'venta_producto',
              productoId: 'p1',
              cantidad: 1,
              movimientoInventarioId: 'm1',
            }),
          ],
          {
            pagado: 80,
            saldo: 0,
            estado: 'cerrada',
          }
        ),
      },
      Inventario: {
        Productos: { p1: { nombre: 'P', stock_actual: 5 } },
        Movimientos: { m1: { tipo: 'salida', producto_id: 'p1', cantidad: 1 } },
      },
    });
    const r = await Promise.allSettled([service.devolverLineas('v1', ['a']), service.devolverLineas('v1', ['a'])]);
    expect(motivos(r)).toEqual([jasmine.stringMatching(/ya se hizo en otro equipo/)]);
    expect(caja().map((m) => [m.tipo, m.monto, m.visitaId])).toEqual([['egreso', 80, 'v1']]);
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(6);
  });

  it('se cierra el navegador después de cobrar: otro equipo lo termina sin duplicar', async () => {
    const { db, caja, service } = preparar({ Visitas: { v1: ticket([linea('a', 100)]) } });
    db.fallarAlEscribir = /Caja\/Movimientos/;
    await service.registrarCobro('v1', [pago(60), pago(40, 'tarjeta')]);
    expect(caja().length).toBe(0);
    db.fallarAlEscribir = null;
    await Promise.all([service.terminarPendientes('v1'), service.terminarPendientes('v1')]);
    expect(caja().map((m) => m.monto)).toEqual([60, 40]);
    expect(db.leer('Katzen/Visitas/v1/pendientesDeGuardar')).toBeNull();
  });

  it('guardar el ticket mientras otro cobra no borra el cobro', async () => {
    const { db, service } = preparar({ Visitas: { v1: ticket([linea('a', 100)]) } });
    await Promise.all([service.registrarCobro('v1', [pago(100)]), service.actualizarVisita('v1', { notas: 'hola' })]);
    expect(db.leer('Katzen/Visitas/v1')).toEqual(
      jasmine.objectContaining({ pagado: 100, estado: 'cerrada', notas: 'hola' })
    );
  });
});

describe('Descuentos y orden de pagos (spec 132)', () => {
  const descuento = {
    descuento: 20,
    descuentoPct: 20,
    descuentoMotivo: 'Cortesía',
    descuentoPorUid: 'u1',
    descuentoPorNombre: 'Ana',
  };

  it('cobra y devuelve sobre monto (ya con descuento) y conserva los campos del descuento', async () => {
    const { db, caja, service } = preparar({ Visitas: { v1: ticket([linea('a', 80, descuento)]) } });
    await service.agregarLinea('v1', linea('b', 45, { ...descuento, descuento: 5 }) as any);
    await service.registrarCobro('v1', [pago(125)]);
    await service.devolverLineas('v1', ['a']);
    expect(caja().map((m) => [m.tipo, m.monto])).toEqual([
      ['ingreso', 125],
      ['egreso', 80],
    ]);
    const [a, b] = db.leer('Katzen/Visitas/v1/lineas');
    expect(a).toEqual(jasmine.objectContaining({ ...descuento, monto: 80, fueDevuelto: true }));
    expect(b).toEqual(jasmine.objectContaining({ ...descuento, descuento: 5, monto: 45 }));
  });

  it('cajaMovimientoIds: el primer pago va primero', async () => {
    const { db, service } = preparar({ Visitas: { v1: ticket([linea('a', 100)]) } });
    await service.registrarCobro('v1', [pago(30)]);
    await service.registrarCobro('v1', [pago(50), pago(20, 'tarjeta')]);
    await service.devolverLineas('v1', ['a']);
    expect(db.leer('Katzen/Visitas/v1/cajaMovimientoIds')).toEqual(['caja-1', 'caja-2', 'caja-3', 'caja-4']);
  });
});

describe('Borrar el ticket deja volver a cobrar (spec 132)', () => {
  const origenes = {
    Banios: {
      x: { visitaId: 'v1', precio_total: 250 },
      otro: { visitaId: 'v9' },
      pagado: { visitaId: 'v1', pagado: true },
    },
    Citas: { x: { visitaId: 'v1' } },
    Vacunas: { x: { visitaId: 'v1' } },
    Historiales_Clinicos: {
      x: { visitaId: 'v1', diagnostico: 'Otitis' },
      cobrado: { visitaId: 'v1', cobradaEnVisitaId: 'v0' },
    },
    Pension: { Estancias: { x: { visitaId: 'v1' } } },
  };
  const lineas = [
    linea('a', 10, { banioId: 'x' }),
    linea('b', 10, { citaId: 'x' }),
    linea('c', 10, { vacunaId: 'x' }),
    linea('d', 10, { historialId: 'x' }),
    linea('e', 10, { pensionId: 'x' }),
    linea('f', 10, { banioId: 'otro' }),
    linea('g', 10, { banioId: 'pagado' }),
    linea('h', 10, { historialId: 'cobrado' }),
  ];
  const libres = ['Banios/x', 'Citas/x', 'Vacunas/x', 'Historiales_Clinicos/x', 'Pension/Estancias/x'];

  it('suelta solo lo que seguía ligado a ese ticket y no tiene cobro; se puede repetir', async () => {
    const { db, service } = preparar({ Visitas: { v1: ticket(lineas) }, ...origenes });
    await service.bajaLogicaVisita('v1');
    await service.bajaLogicaVisita('v1');
    expect(libres.map((r) => db.leer(`Katzen/${r}/visitaId`))).toEqual(libres.map(() => null));
    expect(db.leer('Katzen/Historiales_Clinicos/x/diagnostico')).toBe('Otitis');
    expect(db.leer('Katzen/Banios/otro/visitaId')).toBe('v9');
    expect(db.leer('Katzen/Banios/pagado/visitaId')).toBe('v1');
    expect(db.leer('Katzen/Historiales_Clinicos/cobrado/visitaId')).toBe('v1');
  });

  it('si falla a la mitad, el ticket queda borrado y repetir termina de soltar', async () => {
    const { db, service } = preparar({ Visitas: { v1: ticket(lineas) }, ...origenes });
    db.fallarAlEscribir = /Vacunas/;
    await service.bajaLogicaVisita('v1');
    expect(db.leer('Katzen/Visitas/v1/estado')).toBe('cancelada');
    expect(db.leer('Katzen/Vacunas/x/visitaId')).toBe('v1');
    db.fallarAlEscribir = null;
    await service.bajaLogicaVisita('v1');
    expect(db.leer('Katzen/Vacunas/x/visitaId')).toBeNull();
  });

  it('un servicio ligado a un ticket borrado hace tiempo se puede mandar a cobrar; uno vivo no', async () => {
    const { db, service } = preparar({
      Visitas: { v1: ticket(lineas, { activo: false, estado: 'cancelada' }), v9: ticket([linea('z', 10)]) },
      ...origenes,
    });
    const fila = (id: string): any => ({ id, ...db.leer(`Katzen/Banios/${id}`) });
    const viejo = fila('x'),
      vivo = fila('otro'),
      pagado = fila('pagado');
    for (const f of [viejo, vivo, pagado]) await service.olvidarTicketBorrado(f);
    expect([viejo.visitaId, vivo.visitaId, pagado.visitaId]).toEqual([undefined, 'v9', 'v1']);
    expect(db.leer('Katzen/Banios/x/visitaId')).toBe('v1'); // sin migrar: solo cambia la fila en pantalla
  });
});

describe('Folio con tickets viejos dd/mm/aaaa (spec 132)', () => {
  for (const fecha of ['23/12/2026', '23/12/2026, 10:30', '2026-12-23']) {
    it(`no repite el folio si el otro ticket guardó «${fecha}»`, async () => {
      const { db, service } = preparar({
        Visitas: {
          viejo: ticket([linea('a', 1)], { fecha, folio: 'KV-20261223-004' }),
          v1: ticket([linea('a', 1)], { fecha: '23/12/2026' }),
        },
      });
      expect(await service.asignarFolioSiFalta('v1')).toBe('KV-20261223-005');
      expect(db.leer('Katzen/Visitas/viejo/folio')).toBe('KV-20261223-004');
    });
  }
});
