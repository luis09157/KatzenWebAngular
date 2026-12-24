import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { provideAdminTestStubs, createAuthProfileServiceStub } from '../../core/testing/angularfire-stubs';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { RtdbMemoria } from '../../core/testing/rtdb-memoria';
import { InventarioService } from '../inventario.service';
import { planearImportacion } from './importar-inventario.util';

const PRODUCTOS = 'Katzen/Inventario/Productos';
const MOVS = 'Katzen/Inventario/Movimientos';

const base = (extra: object = {}) => ({
  codigo_barras: '7501',
  nombre: 'Croqueta adulto',
  categoria: 'alimento',
  stock_actual: 10,
  stock_minimo: 2,
  precio_venta: 100,
  precio_compra: 60,
  activo: true,
  ...extra,
});

describe('Importar inventario: guardar (spec 133)', () => {
  let db: RtdbMemoria;
  let inventario: InventarioService;

  const configurar = (rol = 'admin') => {
    TestBed.configureTestingModule({
      providers: [
        ...provideAdminTestStubs(),
        { provide: AngularFireDatabase, useValue: db.angularFire() },
        { provide: AuthProfileService, useValue: createAuthProfileServiceStub(rol as any) },
      ],
    });
    inventario = TestBed.inject(InventarioService);
  };

  beforeEach(() => {
    db = new RtdbMemoria({ Katzen: { Inventario: { Productos: { p1: base({ id: 'p1' }), p2: base({ id: 'p2', codigo_barras: '888', nombre: 'Oculto', activo: false }) } } } });
  });

  const movimientos = () => Object.values((db.leer(MOVS) || {}) as Record<string, any>);
  const productos = () => Object.values((db.leer(PRODUCTOS) || {}) as Record<string, any>);

  async function importar(filas: string[][], opciones?: any) {
    const catalogo = await inventario.leerCatalogoCompleto();
    const plan = planearImportacion(filas, catalogo, opciones);
    return { plan, res: await inventario.importarFilas(plan.filas, catalogo) };
  }

  it('lee también los productos ocultos', async () => {
    configurar();
    const todos = await inventario.leerCatalogoCompleto();
    expect(todos.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('alta nueva: producto y movimiento «Inventario inicial» quedan juntos', async () => {
    configurar();
    const { res } = await importar([
      ['Código', 'Nombre', 'Categoría', 'Precio', 'Costo', 'Existencia', 'Caducidad'],
      ['', 'Pipeta gato', 'Medicamentos', '150', '90', '7', '31/12/2027'],
    ]);
    expect(res).toEqual([jasmine.objectContaining({ ok: true })]);
    const nuevo = productos().find((p) => p.nombre === 'Pipeta gato');
    expect(nuevo).toEqual(
      jasmine.objectContaining({
        categoria: 'medicamento',
        stock_actual: 7,
        precio_venta: 150,
        precio_compra: 90,
        iva_aplicable: false,
        activo: true,
        fecha_caducidad: '2027-12-31',
      })
    );
    expect(nuevo.codigo_barras).toMatch(/^KZ-MED-/);
    expect(nuevo.id).toBe(res[0].productoId!);
    expect(movimientos()).toEqual([
      jasmine.objectContaining({ tipo: 'entrada', producto_id: nuevo.id, cantidad: 7, cantidad_anterior: 0, cantidad_nueva: 7, motivo: 'Inventario inicial (importado)', costo_total: 630 }),
    ]);
  });

  it('alta con existencia 0 no crea movimiento', async () => {
    configurar();
    await importar([['Nombre', 'Precio', 'Existencia'], ['Hueso grande', '50', '0']]);
    expect(productos().find((p) => p.nombre === 'Hueso grande').stock_actual).toBe(0);
    expect(movimientos().length).toBe(0);
  });

  it('existente: deja el número contado con un ajuste', async () => {
    configurar();
    const { res } = await importar([['Código', 'Existencia'], ['7501', '4']]);
    expect(res[0].ok).toBeTrue();
    expect(db.leer(`${PRODUCTOS}/p1/stock_actual`)).toBe(4);
    expect(movimientos()).toEqual([jasmine.objectContaining({ tipo: 'ajuste', cantidad_anterior: 10, cantidad_nueva: 4, motivo: 'Conteo de inventario (importado)' })]);
  });

  it('actualiza precios solo si se pidió y conserva lo demás', async () => {
    configurar();
    await importar([['Código', 'Precio', 'Costo'], ['7501', '130', '70']], { sumarRepetidos: true, actualizarPrecios: true, categoriaPorDefecto: 'accesorio' });
    const p = db.leer(`${PRODUCTOS}/p1`);
    expect(p).toEqual(jasmine.objectContaining({ precio_venta: 130, precio_compra: 70, stock_actual: 10, nombre: 'Croqueta adulto', stock_minimo: 2 }));
    expect(movimientos().length).toBe(0);
  });

  it('volver a importar el mismo archivo no duplica productos ni movimientos', async () => {
    configurar();
    const filas = [
      ['Código', 'Nombre', 'Precio', 'Existencia'],
      ['7501', '', '', '4'],
      ['NUEVO-1', 'Juguete cuerda', '80', '3'],
    ];
    await importar(filas);
    const { plan, res } = await importar(filas);
    expect(plan.resumen).toEqual(jasmine.objectContaining({ crear: 0, actualizar: 0, sinCambios: 2 }));
    expect(res.length).toBe(0);
    expect(productos().filter((p) => p.nombre === 'Juguete cuerda').length).toBe(1);
    expect(movimientos().length).toBe(2);
  });

  it('una fila que falla no detiene a las demás', async () => {
    configurar();
    db.fallarAlEscribir = /Productos\/nuevo-\d+$/;
    const { res } = await importar([
      ['Código', 'Nombre', 'Precio', 'Existencia'],
      ['', 'Falla al guardar', '80', '3'],
      ['7501', '', '', '6'],
    ]);
    expect(res.map((r) => r.ok)).toEqual([false, true]);
    expect(db.leer(`${PRODUCTOS}/p1/stock_actual`)).toBe(6);
    // El alta que falló no dejó movimiento suelto.
    expect(movimientos().every((m) => m.producto_id === 'p1')).toBeTrue();
  });

  it('ajustar existencias exige supervisor; nada se guarda si no lo es', async () => {
    configurar('recepcion');
    const catalogo = await inventario.leerCatalogoCompleto();
    const plan = planearImportacion([['Código', 'Existencia'], ['7501', '4']], catalogo);
    await expectAsync(inventario.importarFilas(plan.filas, catalogo)).toBeRejectedWithError(/supervisor/);
    expect(db.leer(`${PRODUCTOS}/p1/stock_actual`)).toBe(10);
  });

  it('código usado por un producto oculto no se repite en un alta', async () => {
    configurar();
    const catalogo = await inventario.leerCatalogoCompleto();
    const plan = planearImportacion([['Código', 'Nombre', 'Precio', 'Existencia'], ['888', 'Otro', '10', '1']], catalogo);
    // El plan lo reconoce como el producto oculto (no crea otro).
    expect(plan.filas[0].productoId).toBe('p2');
  });

  it('informa el avance', async () => {
    configurar();
    const catalogo = await inventario.leerCatalogoCompleto();
    const plan = planearImportacion([['Nombre', 'Precio', 'Existencia'], ['Uno uno', '1', '1'], ['Dos dos', '2', '2']], catalogo);
    const avance: string[] = [];
    await inventario.importarFilas(plan.filas, catalogo, (h, t) => avance.push(`${h}/${t}`));
    expect(avance).toEqual(['1/2', '2/2']);
  });
});

describe('Alta de producto: la existencia inicial deja movimiento (spec 133)', () => {
  it('crearProducto guarda producto y entrada en una escritura', async () => {
    const db = new RtdbMemoria({ Katzen: { Inventario: { Productos: {} } } });
    TestBed.configureTestingModule({ providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }] });
    const inv = TestBed.inject(InventarioService);
    const id = await inv.crearProducto({
      codigo_barras: 'ABC',
      nombre: 'Vacuna X',
      descripcion: '',
      categoria: 'vacuna',
      subcategoria: '',
      marca: 'S/M',
      presentacion: 'Frasco',
      unidad_medida: 'dosis',
      stock_minimo: 1,
      stock_maximo: 10,
      punto_reorden: 1,
      ubicacion_almacen: '',
      requiere_refrigeracion: true,
      fecha_caducidad_alerta_dias: 60,
      precio_compra: 100,
      precio_venta: 200,
      iva_aplicable: false,
      tasa_iva: 0,
      proveedor_principal_id: '',
      requiere_receta: false,
      controlado: false,
      stock_inicial: 5,
    });
    expect(db.leer(`Katzen/Inventario/Productos/${id}/stock_actual`)).toBe(5);
    const movs = Object.values(db.leer('Katzen/Inventario/Movimientos') || {}) as any[];
    expect(movs).toEqual([jasmine.objectContaining({ tipo: 'entrada', producto_id: id, cantidad: 5, cantidad_nueva: 5 })]);
  });

  it('dos productos sin código de barras ya no chocan', async () => {
    const db = new RtdbMemoria({ Katzen: { Inventario: { Productos: { a: base({ codigo_barras: '' }) } } } });
    TestBed.configureTestingModule({ providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }] });
    const inv = TestBed.inject(InventarioService);
    await expectAsync(
      inv.crearProducto({ ...(base() as any), codigo_barras: '', nombre: 'Otro sin código', descripcion: '', subcategoria: '', marca: '', presentacion: '', unidad_medida: 'unidad', stock_maximo: 10, punto_reorden: 1, ubicacion_almacen: '', requiere_refrigeracion: false, fecha_caducidad_alerta_dias: 30, iva_aplicable: true, proveedor_principal_id: '', requiere_receta: false, controlado: false })
    ).toBeResolved();
  });
});
