import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { firstValueFrom } from 'rxjs';
import { provideAdminTestStubs } from '../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../core/testing/rtdb-memoria';
import { InventarioService } from './inventario.service';
import { clasificarError } from '../core/avisos/avisos.util';
import { ProductoFormData, ProveedorFormData } from '../shared/inventario.models';

/**
 * Spec 140 — CRUD completo del inventario contra una base en memoria que se porta como Firebase
 * (rechaza `undefined`): productos, proveedores, órdenes de compra y movimientos.
 */
describe('Inventario: CRUD completo (spec 140)', () => {
  let db: RtdbMemoria;
  let inv: InventarioService;

  const producto = (extra: Partial<ProductoFormData> = {}): ProductoFormData => ({
    codigo_barras: 'KZ-1',
    nombre: 'Vacuna triple felina',
    descripcion: '',
    categoria: 'vacuna',
    subcategoria: '',
    marca: 'S/M',
    presentacion: 'Frasco 1 dosis',
    unidad_medida: 'dosis',
    stock_minimo: 2,
    stock_maximo: 50,
    punto_reorden: 5,
    ubicacion_almacen: 'Refri',
    requiere_refrigeracion: true,
    fecha_caducidad_alerta_dias: 30,
    precio_compra: 200,
    precio_venta: 500,
    iva_aplicable: false,
    proveedor_principal_id: '',
    requiere_receta: false,
    controlado: false,
    stock_inicial: 10,
    ...extra,
  });

  const proveedor = (extra: Partial<ProveedorFormData> = {}): ProveedorFormData =>
    ({
      nombre_comercial: 'Distribuidora Vet',
      razon_social: '',
      rfc: '',
      contacto_nombre: '',
      contacto_telefono: '81 0000 0000',
      contacto_email: '',
      direccion: '',
      ciudad: 'Monterrey',
      estado: 'NL',
      codigo_postal: '',
      dias_entrega: 3,
      condiciones_pago: 'contado',
      ...extra,
    }) as ProveedorFormData;

  beforeEach(() => {
    db = new RtdbMemoria({ Katzen: { Inventario: {} } });
    TestBed.configureTestingModule({
      providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }],
    });
    inv = TestBed.inject(InventarioService);
  });

  const movs = () => Object.values((db.leer('Katzen/Inventario/Movimientos') || {}) as Record<string, any>);

  describe('Productos', () => {
    it('crear → leer → editar → borrar (se oculta, no se pierde)', async () => {
      const id = await inv.crearProducto(producto());
      let lista = await firstValueFrom(inv.getProductos());
      expect(lista.map((p) => p.nombre)).toEqual(['Vacuna triple felina']);
      expect(lista[0].stock_actual).toBe(10);
      expect(movs()).toEqual([jasmine.objectContaining({ tipo: 'entrada', cantidad: 10, producto_id: id })]);

      await inv.actualizarProducto(id, { nombre: 'Vacuna triple felina (Purevax)', precio_venta: 550 });
      const leido = await firstValueFrom(inv.getProductoById(id));
      expect(leido?.nombre).toBe('Vacuna triple felina (Purevax)');
      expect(leido?.margen_ganancia).toBe(175);
      expect(leido?.stock_actual).toBe(10);

      await inv.eliminarProducto(id);
      lista = await firstValueFrom(inv.getProductos());
      expect(lista.length).toBe(0);
      expect(db.leer(`Katzen/Inventario/Productos/${id}/nombre`)).toBe('Vacuna triple felina (Purevax)');
    });

    it('no deja dos productos activos con el mismo código, pero sí reutilizar el de uno borrado', async () => {
      const id = await inv.crearProducto(producto());
      await expectAsync(inv.crearProducto(producto({ nombre: 'Otro' }))).toBeRejectedWithError(/Ya existe/);
      await inv.eliminarProducto(id);
      await expectAsync(inv.crearProducto(producto({ nombre: 'Otro' }))).toBeResolved();
    });

    it('costo mayor o igual a la venta es un dato a revisar (al crear y al editar)', async () => {
      const crear = inv.crearProducto(producto({ precio_compra: 500, precio_venta: 500 }));
      await expectAsync(crear).toBeRejected();
      const id = await inv.crearProducto(producto());
      try {
        await inv.actualizarProducto(id, { precio_compra: 900 });
        fail('debió rechazar');
      } catch (e) {
        expect(clasificarError(e).tipo).toBe('revisa');
      }
    });

    it('alta sin existencia no inventa movimientos', async () => {
      await inv.crearProducto(producto({ stock_inicial: 0 }));
      expect(movs().length).toBe(0);
    });

    it('buscar no truena con productos viejos sin descripción o con código numérico', async () => {
      await db.angularFire().database.ref('Katzen/Inventario/Productos/viejo').set({ id: 'viejo', nombre: 'Collar', codigo_barras: 7501, activo: true });
      const r = await firstValueFrom(inv.buscarProductos('7501'));
      expect(r.map((p) => p.id)).toEqual(['viejo']);
    });
  });

  describe('Proveedores', () => {
    it('crear → leer → editar → borrar', async () => {
      const id = await inv.crearProveedor(proveedor());
      expect((await firstValueFrom(inv.getProveedores())).map((p) => p.nombre_comercial)).toEqual(['Distribuidora Vet']);
      await inv.actualizarProveedor(id, { contacto_telefono: '81 1111 1111', contacto_email: undefined } as any);
      expect(db.leer(`Katzen/Inventario/Proveedores/${id}/contacto_telefono`)).toBe('81 1111 1111');
      await inv.eliminarProveedor(id);
      expect((await firstValueFrom(inv.getProveedores())).length).toBe(0);
    });

    it('guarda aunque vengan campos vacíos u opcionales sin valor', async () => {
      await expectAsync(inv.crearProveedor(proveedor({ contacto_email: undefined as any, rfc: undefined as any }))).toBeResolved();
    });
  });

  describe('Órdenes de compra', () => {
    let pid: string;
    let provId: string;
    beforeEach(async () => {
      pid = await inv.crearProducto(producto({ stock_inicial: 0 }));
      provId = await inv.crearProveedor(proveedor());
    });

    const crearOrden = () =>
      inv.crearOrdenCompra({
        proveedor_id: provId,
        fecha_orden: '2026-12-24',
        fecha_entrega_esperada: '2026-12-27',
        productos: [{ producto_id: pid, cantidad_solicitada: 10, cantidad_recibida: 0, precio_unitario: 200, subtotal: 2000 }],
        subtotal: 2000,
        impuestos: 0,
        total: 2000,
        observaciones: undefined,
      });

    it('crear → recibir parcial (con lote) → recibir el resto → queda «recibida»', async () => {
      await crearOrden();
      let ordenes = await firstValueFrom(inv.getOrdenesCompra());
      expect(ordenes.length).toBe(1);
      const oid = ordenes[0].id!;

      await inv.recibirOrdenCompra(oid, [{ producto_id: pid, cantidad_a_recibir: 4, lote_numero: 'L-1', lote_fecha_caducidad: '2027-05-01' }], '');
      expect(db.leer(`Katzen/Inventario/Productos/${pid}/stock_actual`)).toBe(4);
      expect(db.leer(`Katzen/Inventario/OrdenesCompra/${oid}/estado`)).toBe('parcial');
      expect(db.leer(`Katzen/Inventario/Productos/${pid}/fecha_caducidad`)).toBe('2027-05-01');

      await inv.recibirOrdenCompra(oid, [{ producto_id: pid, cantidad_a_recibir: 6 }], 'resto');
      expect(db.leer(`Katzen/Inventario/Productos/${pid}/stock_actual`)).toBe(10);
      expect(db.leer(`Katzen/Inventario/OrdenesCompra/${oid}/estado`)).toBe('recibida');
      expect(movs().filter((m) => m.orden_compra_id === oid).length).toBe(2);
    });

    it('si la entrada falla, la orden NO queda marcada como recibida', async () => {
      await crearOrden();
      const oid = (await firstValueFrom(inv.getOrdenesCompra()))[0].id!;
      db.fallarAlEscribir = /Inventario\/Movimientos/;
      await expectAsync(inv.recibirOrdenCompra(oid, [{ producto_id: pid, cantidad_a_recibir: 4 }], '')).toBeRejected();
      db.fallarAlEscribir = null;
      expect(db.leer(`Katzen/Inventario/OrdenesCompra/${oid}/estado`)).toBe('borrador');
      expect(db.leer(`Katzen/Inventario/Productos/${pid}/stock_actual`)).toBe(0);
    });

    it('cancelar', async () => {
      await crearOrden();
      const oid = (await firstValueFrom(inv.getOrdenesCompra()))[0].id!;
      await inv.cancelarOrdenCompra(oid);
      expect(db.leer(`Katzen/Inventario/OrdenesCompra/${oid}/estado`)).toBe('cancelada');
    });
  });

  describe('Movimientos', () => {
    let pid: string;
    beforeEach(async () => {
      pid = await inv.crearProducto(producto({ stock_inicial: 10 }));
    });
    const stock = () => db.leer(`Katzen/Inventario/Productos/${pid}/stock_actual`);

    it('entrada, salida, merma y ajuste dejan la existencia correcta y su movimiento', async () => {
      await inv.registrarEntrada(pid, 5, 200);
      expect(stock()).toBe(15);
      await inv.registrarSalida(pid, 3, 'Uso en consulta', 'pac-1', 'hist-1');
      expect(stock()).toBe(12);
      await inv.registrarMerma(pid, 2, 'Merma por caducidad');
      expect(stock()).toBe(10);
      await inv.registrarAjuste(pid, 8, 'Conteo físico');
      expect(stock()).toBe(8);
      const tipos = movs().map((m) => m.tipo).sort();
      expect(tipos).toEqual(['ajuste', 'entrada', 'entrada', 'merma', 'salida']);
      expect(movs().find((m) => m.tipo === 'salida')).toEqual(jasmine.objectContaining({ paciente_id: 'pac-1', historial_clinico_id: 'hist-1' }));
      const delHistorial = await firstValueFrom(inv.getMovimientosPorHistorial('hist-1'));
      expect(delHistorial.length).toBe(1);
    });

    it('sacar más de lo que hay no cambia nada y es un dato a revisar', async () => {
      await expectAsync(inv.registrarSalida(pid, 99, 'Uso en consulta')).toBeRejected();
      await expectAsync(inv.registrarMerma(pid, 99, 'Merma por caducidad')).toBeRejected();
      expect(stock()).toBe(10);
      expect(movs().length).toBe(1);
    });
  });
});
