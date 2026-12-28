import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { provideAdminTestStubs } from '../../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../../core/testing/rtdb-memoria';
import { InventarioService } from '../inventario.service';

const PRODUCTOS = 'Katzen/Inventario/Productos';
const MOVIMIENTOS = 'Katzen/Inventario/Movimientos';

describe('Inventario del día a día: guardar (spec 146)', () => {
  let db: RtdbMemoria;
  let inventario: InventarioService;
  const movimientos = (): any[] => Object.values(db.leer(MOVIMIENTOS) || {});

  beforeEach(() => {
    db = new RtdbMemoria({
      Katzen: {
        Inventario: {
          Productos: {
            a: { nombre: 'Amoxicilina', stock_actual: 3, precio_compra: 50, precio_venta: 90, fecha_caducidad: '2027-02-28' },
            b: { nombre: 'Croqueta', stock_actual: 8, precio_compra: 200, precio_venta: 320 },
          },
        },
      },
    });
    TestBed.configureTestingModule({
      providers: [
        ...provideAdminTestStubs(),
        { provide: AngularFireDatabase, useValue: db.angularFire() },
        { provide: AuthProfileService, useValue: { getEffectiveStaffRole: async () => 'doctor' } },
      ],
    });
    inventario = TestBed.inject(InventarioService);
  });

  it('guarda varios productos con caducidad, proveedor y factura', async () => {
    const r = await inventario.registrarEntradaVarios(
      [
        { productoId: 'a', cantidad: 10, caducidad: '2027-11-30' },
        { productoId: 'b', cantidad: 6 },
      ],
      { proveedorId: 'prov1', factura: ' F-12 ' }
    );
    expect(r.lineas.length).toBe(2);
    expect(db.leer(`${PRODUCTOS}/a`)).toEqual(
      jasmine.objectContaining({ stock_actual: 13, fecha_caducidad: '2027-02-28', precio_compra: 50, precio_venta: 90 })
    );
    expect(db.leer(`${PRODUCTOS}/b/stock_actual`)).toBe(14);
    expect(movimientos()[0]).toEqual(
      jasmine.objectContaining({
        tipo: 'entrada',
        cantidad_anterior: 3,
        cantidad_nueva: 13,
        costo_unitario: 50,
        costo_total: 500,
        fecha_caducidad: '2027-11-30',
        proveedor_id: 'prov1',
        numero_factura: 'F-12',
      })
    );
  });

  it('si algo falla no queda nada a medias', async () => {
    db.fallarAlEscribir = /Productos\/b/;
    await expectAsync(
      inventario.registrarEntradaVarios([
        { productoId: 'a', cantidad: 10 },
        { productoId: 'b', cantidad: 6 },
      ])
    ).toBeRejected();
    expect(db.leer(`${PRODUCTOS}/a/stock_actual`)).toBe(3);
    expect(movimientos()).toEqual([]);
  });

  it('da de alta un producto sin precio y deja de estar pendiente al ponérselo', async () => {
    const r = await inventario.registrarEntradaVarios([
      { nuevo: { nombre: ' Vacuna nueva ', categoria: 'vacuna', codigo: '750999' }, cantidad: 4, caducidad: '2027-03-31' },
    ]);
    const ruta = `${PRODUCTOS}/${r.lineas[0].productoId}`;
    expect(db.leer(ruta)).toEqual(
      jasmine.objectContaining({
        nombre: 'Vacuna nueva',
        codigo_barras: '750999',
        stock_actual: 4,
        precio_venta: 0,
        falta_precio: true,
        fecha_caducidad: '2027-03-31',
      })
    );
    await inventario.actualizarProducto(r.lineas[0].productoId, { precio_venta: 350, precio_compra: 200 });
    expect(db.leer(`${ruta}/falta_precio`)).toBeNull();
  });

  it('deshace la entrada y regresa la caducidad anterior', async () => {
    const r = await inventario.registrarEntradaVarios([{ productoId: 'a', cantidad: 10, caducidad: '2027-01-31' }]);
    expect(db.leer(`${PRODUCTOS}/a/fecha_caducidad`)).toBe('2027-01-31');
    await inventario.deshacerEntrada(r);
    expect(db.leer(`${PRODUCTOS}/a`)).toEqual(
      jasmine.objectContaining({ stock_actual: 3, fecha_caducidad: '2027-02-28' })
    );
    expect(movimientos().length).toBe(2);
  });

  it('guarda el lote, y al deshacer lo da de baja', async () => {
    const r = await inventario.registrarEntradaVarios([{ productoId: 'b', cantidad: 6, caducidad: '2027-05-31', lote: ' L-9 ' }]);
    const lotes = (): any[] => Object.values(db.leer('Katzen/Inventario/Lotes/b') || {});
    expect(lotes()[0]).toEqual(
      jasmine.objectContaining({ numero_lote: 'L-9', fecha_caducidad: '2027-05-31', cantidad_actual: 6, activo: true })
    );
    expect(db.leer(`${PRODUCTOS}/b`)).toEqual(jasmine.objectContaining({ fecha_caducidad: '2027-05-31', lote_actual: 'L-9' }));
    await inventario.deshacerEntrada(r);
    expect(lotes()[0]).toEqual(jasmine.objectContaining({ cantidad_actual: 0, activo: false }));
    expect(db.leer(`${PRODUCTOS}/b/fecha_caducidad`)).toBeFalsy();
  });

  it('cambiar la caducidad también corrige el lote que sale primero', async () => {
    await inventario.registrarEntradaVarios([{ productoId: 'b', cantidad: 6, caducidad: '2027-05-31' }]);
    await inventario.registrarEntradaVarios([{ productoId: 'b', cantidad: 2, caducidad: '2027-08-31' }]);
    await inventario.cambiarCaducidad('b', '2027-12-31');
    expect(db.leer(`${PRODUCTOS}/b/fecha_caducidad`)).toBe('2027-08-31');
    const fechas = Object.values(db.leer('Katzen/Inventario/Lotes/b') as Record<string, any>).map((l) => l.fecha_caducidad);
    expect(fechas.sort()).toEqual(['2027-08-31', '2027-12-31']);
  });

  it('no deshace si ya salió parte de lo que llegó', async () => {
    const r = await inventario.registrarEntradaVarios([{ productoId: 'a', cantidad: 10 }]);
    await inventario.registrarSalida('a', 5, 'uso_consulta');
    await expectAsync(inventario.deshacerEntrada(r)).toBeRejectedWithError(/Amoxicilina/);
    expect(db.leer(`${PRODUCTOS}/a/stock_actual`)).toBe(8);
  });

  it('deshacer una salida regresa la pieza a su lote y la caducidad, una sola vez', async () => {
    await inventario.registrarEntradaVarios([{ productoId: 'b', cantidad: 1, caducidad: '2027-05-31', lote: 'L-1' }]);
    await inventario.registrarEntradaVarios([{ productoId: 'b', cantidad: 4, caducidad: '2027-08-31', lote: 'L-2' }]);
    const quedan = () =>
      Object.values(db.leer('Katzen/Inventario/Lotes/b') as Record<string, any>).map((l) => [l.numero_lote, l.cantidad_actual]).sort();
    const salida = await inventario.registrarSalida('b', 1, 'uso_consulta');
    await inventario.deshacerSalida(salida);
    expect(quedan()).toEqual([['L-1', 1], ['L-2', 4]]);
    expect(db.leer(`${PRODUCTOS}/b`)).toEqual(
      jasmine.objectContaining({ stock_actual: 13, fecha_caducidad: '2027-05-31', lote_actual: 'L-1' })
    );
    await expectAsync(inventario.deshacerSalida(salida)).toBeRejected();
    expect(db.leer(`${PRODUCTOS}/b/stock_actual`)).toBe(13);
  });

  it('deshacer una salida sin lotes solo regresa la existencia', async () => {
    const salida = await inventario.registrarSalida('a', 1, 'uso_consulta');
    await inventario.deshacerSalida(salida);
    expect(db.leer(`${PRODUCTOS}/a`)).toEqual(jasmine.objectContaining({ stock_actual: 3, fecha_caducidad: '2027-02-28' }));
  });
});
