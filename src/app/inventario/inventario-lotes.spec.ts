import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { provideAdminTestStubs } from '../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../core/testing/rtdb-memoria';
import { InventarioService } from './inventario.service';
import { clasificarError } from '../core/avisos/avisos.util';

/** Spec 139 — lotes y caducidad al recibir, salidas FEFO con fracciones, alta con caducidad. */
describe('Inventario: lotes, caducidad y fracciones (spec 139)', () => {
  let db: RtdbMemoria;
  let inv: InventarioService;
  const AMOXI = {
    id: 'p1',
    codigo_barras: '7501',
    nombre: 'Amoxicilina suspensión',
    categoria: 'medicamento',
    unidad_medida: 'ml',
    unidad_compra: 'frasco',
    contenido_por_unidad: 100,
    stock_actual: 0,
    stock_minimo: 50,
    precio_compra: 3,
    precio_venta: 6,
    activo: true,
  };

  beforeEach(() => {
    db = new RtdbMemoria({ Katzen: { Inventario: { Productos: { p1: AMOXI } } } });
    TestBed.configureTestingModule({
      providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }],
    });
    inv = TestBed.inject(InventarioService);
  });

  const lotes = () => Object.values((db.leer('Katzen/Inventario/Lotes/p1') || {}) as Record<string, any>);
  const movs = () => Object.values((db.leer('Katzen/Inventario/Movimientos') || {}) as Record<string, any>);

  it('«Llegó mercancía» guarda lote, caducidad, proveedor y factura (antes se perdían)', async () => {
    await inv.registrarEntrada('p1', 500, 3, 'Compra', undefined, '', {
      lote_numero: 'L-2207',
      lote_fecha_caducidad: '2027-03-01',
      proveedor_id: 'prov1',
      numero_factura: 'F-99',
    });
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(500);
    expect(movs()[0]).toEqual(
      jasmine.objectContaining({ lote_numero: 'L-2207', fecha_caducidad: '2027-03-01', proveedor_id: 'prov1', numero_factura: 'F-99' })
    );
    expect(lotes()).toEqual([
      jasmine.objectContaining({ numero_lote: 'L-2207', fecha_caducidad: '2027-03-01', cantidad_inicial: 500, cantidad_actual: 500 }),
    ]);
    expect(db.leer('Katzen/Inventario/Productos/p1/fecha_caducidad')).toBe('2027-03-01');
    expect(db.leer('Katzen/Inventario/Productos/p1/lote_actual')).toBe('L-2207');
  });

  it('el producto muestra la caducidad más próxima aunque el lote nuevo caduque después', async () => {
    await inv.registrarEntrada('p1', 100, 3, 'Compra', undefined, '', { lote_numero: 'A', lote_fecha_caducidad: '2027-03-01' });
    await inv.registrarEntrada('p1', 100, 3, 'Compra', undefined, '', { lote_numero: 'B', lote_fecha_caducidad: '2027-12-01' });
    expect(db.leer('Katzen/Inventario/Productos/p1/fecha_caducidad')).toBe('2027-03-01');
  });

  it('una salida de 2.5 ml descuenta del lote que caduca antes y no deja decimales raros', async () => {
    await inv.registrarEntrada('p1', 100, 3, 'Compra', undefined, '', { lote_numero: 'B', lote_fecha_caducidad: '2027-12-01' });
    await inv.registrarEntrada('p1', 2, 3, 'Compra', undefined, '', { lote_numero: 'A', lote_fecha_caducidad: '2027-03-01' });
    await inv.registrarSalida('p1', 2.5, 'Uso en consulta');
    await new Promise((r) => setTimeout(r, 0)); // los lotes se descuentan sin detener la salida
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(99.5);
    const porLote = Object.fromEntries(lotes().map((l: any) => [l.numero_lote, l.cantidad_actual]));
    expect(porLote).toEqual({ A: 0, B: 99.5 });
    expect(db.leer('Katzen/Inventario/Productos/p1/fecha_caducidad')).toBe('2027-12-01');
  });

  it('0.1 + 0.2 ml queda en 0.3 exacto', async () => {
    await inv.registrarEntrada('p1', 0.1, 3);
    await inv.registrarEntrada('p1', 0.2, 3);
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(0.3);
  });

  it('pedir más de lo que hay es un dato a revisar, no una falla del sistema', async () => {
    await inv.registrarEntrada('p1', 1, 3);
    try {
      await inv.registrarSalida('p1', 5, 'Uso en consulta');
      fail('debió rechazar');
    } catch (e) {
      expect(clasificarError(e).tipo).toBe('revisa');
    }
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(1);
  });

  it('alta con caducidad deja la existencia inicial como primer lote', async () => {
    const id = await inv.crearProducto({
      codigo_barras: 'NUEVO-1',
      nombre: 'Meloxicam 1.5 mg/ml',
      descripcion: '',
      categoria: 'medicamento',
      subcategoria: '',
      marca: 'S/M',
      presentacion: 'Frasco 10 ml',
      unidad_medida: 'ml',
      unidad_compra: 'frasco',
      contenido_por_unidad: 10,
      stock_minimo: 5,
      stock_maximo: 100,
      punto_reorden: 10,
      ubicacion_almacen: '',
      requiere_refrigeracion: false,
      fecha_caducidad_alerta_dias: 30,
      precio_compra: 20,
      precio_venta: 35,
      iva_aplicable: false,
      proveedor_principal_id: '',
      requiere_receta: true,
      controlado: false,
      stock_inicial: 30,
      fecha_caducidad: '2027-06-01',
      lote_actual: 'M-1',
      principio_activo: 'Meloxicam',
      concentracion: '1.5 mg/ml',
    });
    const p = db.leer(`Katzen/Inventario/Productos/${id}`) as any;
    expect(p).toEqual(jasmine.objectContaining({ stock_actual: 30, fecha_caducidad: '2027-06-01', principio_activo: 'Meloxicam', contenido_por_unidad: 10 }));
    const l = Object.values(db.leer(`Katzen/Inventario/Lotes/${id}`) as Record<string, any>);
    expect(l).toEqual([jasmine.objectContaining({ numero_lote: 'M-1', cantidad_actual: 30, fecha_caducidad: '2027-06-01' })]);
  });

  it('el código repetido se detecta sin bajar todo el catálogo (texto o número)', async () => {
    await db.angularFire().database.ref('Katzen/Inventario/Productos/p2').set({ id: 'p2', codigo_barras: 7509, nombre: 'Viejo', activo: true });
    expect(await inv.existeCodigoActivo('7501')).toBeTrue();
    expect(await inv.existeCodigoActivo('7509')).toBeTrue();
    expect(await inv.existeCodigoActivo('7501', 'p1')).toBeFalse();
    expect(await inv.existeCodigoActivo('NO-EXISTE')).toBeFalse();
  });
});
