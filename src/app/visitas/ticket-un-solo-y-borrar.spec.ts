import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { RtdbMemoria } from '../core/testing/rtdb-memoria';
import { CurrentStaffService } from '../core/services/current-staff.service';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { ClientesService } from '../clientes/clientes.service';
import { CajaService } from '../finanzas/caja.service';

import { InventarioService } from '../inventario/inventario.service';
import { VisitasService } from './visitas.service';

const PRODUCTOS = {
  p1: { nombre: 'Croqueta', stock_actual: 8, stock_minimo: 0, activo: true, codigo_barras: 'CROQ' },
  p2: { nombre: 'Shampoo', stock_actual: 4, stock_minimo: 0, activo: true, codigo_barras: 'SHAM' },
  kit: {
    nombre: 'Paquete',
    stock_actual: 0,
    activo: true,
    codigo_barras: 'KIT1',
    esKit: true,
    kitComponentes: [
      { codigo: 'CROQ', cantidad: 2 },
      { codigo: 'SHAM', cantidad: 1 },
    ],
  },
};

const venta = (extra: object) => ({ descripcion: 'Venta', monto: 100, categoria: 'venta_producto', ...extra });

const ticket = (lineas: object[], extra: object = {}) => ({
  cliente_id: 'c1',
  fecha: '2026-12-22',
  estado: 'abierta',
  lineas,
  total: 100 * lineas.length,
  pagado: 0,
  saldo: 100 * lineas.length,
  activo: true,
  created_at: '2026-12-22T10:00:00.000Z',
  ...extra,
});

function preparar(visitas: object = {}, movimientos: object = {}) {
  const db = new RtdbMemoria({
    Katzen: {
      Cliente: { c1: { nombre: 'Ana' } },
      Visitas: visitas,
      Inventario: { Productos: PRODUCTOS, Movimientos: movimientos },
    },
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: AngularFireDatabase, useValue: db.angularFire() },
      {
        provide: CurrentStaffService,
        useValue: { getStaffId: async () => 'staff', getStaffLabel: async () => 'Staff' },
      },
      { provide: AuthProfileService, useValue: {} },
      { provide: ClientesService, useValue: { actualizarCliente: async () => undefined } },
      {
        provide: CajaService,
        useValue: { armarMovimiento: async (row: object) => ({ id: 'caja-1', row: JSON.parse(JSON.stringify(row)) }) },
      },
    ],
  });
  const stock = (id: string) => db.leer(`Katzen/Inventario/Productos/${id}/stock_actual`);
  const entradas = () =>
    Object.values((db.leer('Katzen/Inventario/Movimientos') || {}) as Record<string, any>).filter(
      (m) => m.tipo === 'entrada'
    );
  return { db, stock, entradas, service: TestBed.inject(VisitasService) };
}

const SALIDA_P1 = { m1: { tipo: 'salida', producto_id: 'p1', cantidad: 2 } };

describe('Un solo ticket por cliente y día (spec 127)', () => {
  const servicio = { cliente_id: 'c1', paciente_id: 'm1', monto: 100 };

  it('baño (22/12/2026) y consulta (2026-12-22) caen en el mismo ticket sin perder líneas', async () => {
    const { db, service } = preparar();
    const a = await service.agregarServicioAVisita({
      ...servicio,
      descripcion: 'Baño',
      categoria: 'banio',
      fecha: '22/12/2026',
    });
    const b = await service.agregarServicioAVisita({
      ...servicio,
      descripcion: 'Consulta',
      categoria: 'consulta',
      fecha: '22/12/2026, 1',
    });
    const c = await service.agregarServicioAVisita({
      ...servicio,
      descripcion: 'Vacuna',
      categoria: 'vacuna',
      fecha: '2026-12-22',
    });
    expect(b.visitaId).toBe(a.visitaId);
    expect(c.visitaId).toBe(a.visitaId);
    const visitas = db.leer('Katzen/Visitas');
    expect(Object.keys(visitas).length).toBe(1);
    expect(visitas[a.visitaId].lineas.map((l: any) => l.descripcion)).toEqual(['Baño', 'Consulta', 'Vacuna']);
    expect(Object.keys(db.leer('Katzen/Caja/TicketDelDia'))).toEqual(['2026-12-22']);
  });
});

describe('Borrar ticket abierto regresa el inventario (spec 127)', () => {
  it('regresa lo que salió una sola vez, aunque se borre dos veces', async () => {
    const { db, stock, entradas, service } = preparar(
      { v1: ticket([venta({ id: 'l1', productoId: 'p1', movimientoInventarioId: 'm1' })]) },
      SALIDA_P1
    );
    await service.bajaLogicaVisita('v1');
    await service.bajaLogicaVisita('v1');
    expect(stock('p1')).toBe(10);
    expect(entradas().length).toBe(1);
    expect(entradas()[0]).toEqual(jasmine.objectContaining({ producto_id: 'p1', cantidad: 2, visitaId: 'v1' }));
    expect(db.leer('Katzen/Visitas/v1')).toEqual(
      jasmine.objectContaining({ activo: false, estado: 'cancelada', saldo: 0 })
    );
  });

  it('kit: regresa los componentes, no el paquete (vendido antes o después de este cambio)', async () => {
    const mov = { m1: { tipo: 'salida', producto_id: 'p1', cantidad: 4 } };
    const linea = { id: 'l1', productoId: 'kit', cantidad: 2, movimientoInventarioId: 'm1' };
    const nueva = {
      ...linea,
      salidasInventario: [
        { productoId: 'p1', cantidad: 4 },
        { productoId: 'p2', cantidad: 2 },
      ],
    };
    for (const l of [linea, nueva]) {
      TestBed.resetTestingModule();
      const { stock, service } = preparar({ v1: ticket([venta(l)]) }, mov);
      await service.bajaLogicaVisita('v1');
      expect([stock('p1'), stock('p2'), stock('kit')]).toEqual([12, 6, 0]);
    }
  });

  it('con pagos no borra ni regresa existencias', async () => {
    const { db, stock, service } = preparar(
      {
        v1: ticket([venta({ id: 'l1', productoId: 'p1', movimientoInventarioId: 'm1' })], {
          pagado: 40,
          saldo: 60,
          estado: 'parcial',
        }),
      },
      SALIDA_P1
    );
    await expectAsync(service.bajaLogicaVisita('v1')).toBeRejectedWithError(/cobros/);
    expect(stock('p1')).toBe(8);
    expect(db.leer('Katzen/Visitas/v1/activo')).toBeTrue();
  });

  it('no regresa líneas ya devueltas ni productos que nunca se descontaron', async () => {
    const { stock, entradas, service } = preparar(
      {
        v1: ticket([
          venta({ id: 'l1', productoId: 'p1', movimientoInventarioId: 'm1', fueDevuelto: true }),
          venta({ id: 'l2', productoId: 'p2', cantidad: 3 }),
        ]),
      },
      SALIDA_P1
    );
    await service.bajaLogicaVisita('v1');
    expect([stock('p1'), stock('p2')]).toEqual([8, 4]);
    expect(entradas().length).toBe(0);
  });

  it('si falla a la mitad no regresa nada, deja el ticket abierto y al reintentar regresa una vez', async () => {
    const { db, stock, entradas, service } = preparar(
      { v1: ticket([venta({ id: 'l1', productoId: 'p1', movimientoInventarioId: 'm1' })]) },
      SALIDA_P1
    );
    db.fallarAlEscribir = /Inventario\/Movimientos/;
    await expectAsync(service.bajaLogicaVisita('v1')).toBeRejected();
    expect(stock('p1')).toBe(8);
    expect(db.leer('Katzen/Visitas/v1')).toEqual(
      jasmine.objectContaining({ activo: true, estado: 'abierta', saldo: 100 })
    );
    db.fallarAlEscribir = null;
    await service.bajaLogicaVisita('v1');
    expect(stock('p1')).toBe(10);
    expect(entradas().length).toBe(1);
  });
});

describe('Devolución de ticket con producto (spec 127)', () => {
  const cobrado = () => ({
    v1: ticket([venta({ id: 'l1', productoId: 'p1', cantidad: 2, movimientoInventarioId: 'm1' })], {
      pagado: 100,
      saldo: 0,
      estado: 'cerrada',
    }),
  });

  it('deja egreso, línea devuelta, existencia y movimiento', async () => {
    const { db, stock, entradas, service } = preparar(cobrado(), SALIDA_P1);
    await service.devolverLineas('v1', ['l1']);
    expect(stock('p1')).toBe(10);
    expect(entradas().length).toBe(1);
    expect(db.leer('Katzen/Visitas/v1/lineas')[0].fueDevuelto).toBeTrue();
    expect(db.leer('Katzen/Caja/Movimientos/caja-1/monto')).toBe(100);
  });

  it('si el inventario falla a la mitad queda apuntado y se termina una sola vez (spec 132)', async () => {
    const { db, stock, entradas, service } = preparar(cobrado(), SALIDA_P1);
    db.fallarAlEscribir = /Inventario\/Movimientos/;
    await service.devolverLineas('v1', ['l1']);
    expect(db.leer('Katzen/Caja/Movimientos/caja-1/monto')).toBe(100);
    db.fallarAlEscribir = null;
    await service.terminarPendientes('v1');
    await service.terminarPendientes('v1');
    expect(stock('p1')).toBe(10);
    expect(entradas().length).toBe(1);
    expect(db.leer('Katzen/Visitas/v1/pendientesDeGuardar')).toBeNull();
  });
});

describe('Lo devuelto regresa a su lote (spec 156)', () => {
  const LOTES = 'Katzen/Inventario/Lotes/p1';
  const lote = (id: string, cad: string, n: number) => ({
    id,
    producto_id: 'p1',
    numero_lote: id.toUpperCase(),
    fecha_caducidad: cad,
    cantidad_inicial: 5,
    cantidad_actual: n,
    activo: true,
  });
  // De 8 piezas, se venden 3: 1 del lote A (se acaba) y 2 del B.
  async function vender(pagado: boolean) {
    const p = preparar();
    await p.db
      .angularFire()
      .database.ref(LOTES)
      .set({ a: lote('a', '2027-01-01', 1), b: lote('b', '2027-06-01', 5) });
    const mov = await TestBed.inject(InventarioService).registrarSalida('p1', 3, 'venta_directa');
    const linea = venta({ id: 'l1', productoId: 'p1', cantidad: 3, movimientoInventarioId: mov });
    await p.db
      .angularFire()
      .database.ref('Katzen/Visitas/v1')
      .set(ticket([linea], pagado ? { pagado: 100, saldo: 0, estado: 'cerrada' } : {}));
    const enLotes = () => [p.db.leer(`${LOTES}/a/cantidad_actual`), p.db.leer(`${LOTES}/b/cantidad_actual`)];
    const caducidad = () => p.db.leer('Katzen/Inventario/Productos/p1/fecha_caducidad');
    return { ...p, mov, enLotes, caducidad };
  }

  it('la salida anota de qué lotes tomó', async () => {
    const { db, mov, enLotes, caducidad } = await vender(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(enLotes()).toEqual([0, 3]);
    expect(caducidad()).toBe('2027-06-01');
    expect(db.leer(`Katzen/Inventario/Movimientos/${mov}/lotes`)).toEqual([
      { id: 'a', cantidad: 1 },
      { id: 'b', cantidad: 2 },
    ]);
  });

  it('borrar el ticket regresa cada pieza a su lote, una sola vez', async () => {
    const { stock, service, enLotes, caducidad } = await vender(false);
    await service.bajaLogicaVisita('v1');
    await service.bajaLogicaVisita('v1');
    expect([stock('p1'), ...enLotes()]).toEqual([8, 1, 5]);
    expect(caducidad()).toBe('2027-01-01');
  });

  it('devolver regresa cada pieza a su lote', async () => {
    const { stock, service, enLotes, caducidad } = await vender(true);
    await service.devolverLineas('v1', ['l1']);
    expect([stock('p1'), ...enLotes()]).toEqual([8, 1, 5]);
    expect(caducidad()).toBe('2027-01-01');
  });

  it('si la devolución se corta a la mitad y se termina después, el lote no se suma doble', async () => {
    const { db, stock, service, enLotes } = await vender(true);
    db.fallarAlEscribir = /Lotes\/p1\/b/;
    await service.devolverLineas('v1', ['l1']);
    expect(enLotes()).toEqual([1, 3]);
    db.fallarAlEscribir = null;
    await service.terminarPendientes('v1');
    await service.terminarPendientes('v1');
    expect([stock('p1'), ...enLotes()]).toEqual([8, 1, 5]);
  });

  it('una venta que no se pudo guardar también regresa a su lote', async () => {
    const { stock, mov, enLotes } = await vender(false);
    await TestBed.inject(InventarioService).revertirSalida(mov, 'p1', 3, 'x');
    expect([stock('p1'), ...enLotes()]).toEqual([8, 1, 5]);
  });

  it('una venta anterior, sin lotes anotados, solo regresa a la existencia', async () => {
    const { db, stock, mov, service, enLotes } = await vender(false);
    await new Promise((r) => setTimeout(r, 0));
    await db.angularFire().database.ref(`Katzen/Inventario/Movimientos/${mov}/lotes`).set(null);
    await service.bajaLogicaVisita('v1');
    expect([stock('p1'), ...enLotes()]).toEqual([8, 0, 3]);
  });
});
