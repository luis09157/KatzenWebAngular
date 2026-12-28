import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import Swal from 'sweetalert2';
import { provideAdminTestStubs } from '../../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../../core/testing/rtdb-memoria';
import { CLAVE_BORRADOR_CONTEO } from './conteo.util';
import { ConteoComponent } from './conteo.component';

describe('ConteoComponent (spec 136)', () => {
  let db: RtdbMemoria;
  let f: ComponentFixture<ConteoComponent>;
  let c: ConteoComponent;
  let dialogo: jasmine.SpyObj<MatDialog>;

  const prod = (id: string, codigo: string, nombre: string, stock: number) => ({ id, codigo_barras: codigo, nombre, stock_actual: stock, precio_venta: 100, precio_compra: 50, categoria: 'alimento', activo: true });

  beforeEach(async () => {
    localStorage.removeItem(CLAVE_BORRADOR_CONTEO);
    db = new RtdbMemoria({ Katzen: { Inventario: { Productos: { p1: prod('p1', '7501', 'Croqueta adulto', 10), p2: prod('p2', '7502', 'Shampoo avena', 3) } } } });
    dialogo = jasmine.createSpyObj('MatDialog', ['open']);
    await TestBed.configureTestingModule({
      imports: [ConteoComponent, NoopAnimationsModule],
      providers: [...provideAdminTestStubs().filter((x: any) => x?.provide !== Router && x?.provide !== ActivatedRoute), provideRouter([]), { provide: AngularFireDatabase, useValue: db.angularFire() }],
    })
      .overrideProvider(MatDialog, { useValue: dialogo })
      .compileComponents();
    f = TestBed.createComponent(ConteoComponent);
    c = f.componentInstance;
    f.detectChanges();
    await f.whenStable();
    await c.cargarCatalogo();
    f.detectChanges();
  });

  afterEach(() => localStorage.removeItem(CLAVE_BORRADOR_CONTEO));

  const escanear = (codigo: string, cantidad: number) => {
    c.busqueda = codigo;
    c.alEscribir();
    c.alEnter();
    c.cantidad = cantidad;
    c.guardarCantidad();
  };

  it('escanear + cantidad + Enter: queda en la lista y en el borrador', () => {
    escanear('7501', 8);
    expect(c.conteo.renglones[0]).toEqual(jasmine.objectContaining({ productoId: 'p1', contado: 8, enSistema: 10 }));
    expect(c.elegido).toBeNull();
    expect(JSON.parse(localStorage.getItem(CLAVE_BORRADOR_CONTEO)!).renglones.length).toBe(1);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Faltan 2');
  });

  it('el mismo producto en otro anaquel se suma', () => {
    escanear('7501', 4);
    escanear('7501', 3);
    expect(c.conteo.renglones[0].contado).toBe(7);
  });

  it('sin cantidad pide escribirla', () => {
    c.busqueda = '7502';
    c.alEnter();
    c.cantidad = null;
    c.guardarCantidad();
    expect(c.avisoCantidad).toContain('cuántos');
    expect(c.conteo.renglones.length).toBe(0);
  });

  it('un código que no existe ofrece darlo de alta con ese código', () => {
    c.busqueda = '999888777';
    c.alEscribir();
    c.alEnter();
    expect(c.noEncontrado).toBe('999888777');
    dialogo.open.and.returnValue({ afterClosed: () => of(false) } as any);
    c.darDeAlta();
    expect(dialogo.open.calls.mostRecent().args[1]!.data).toEqual(jasmine.objectContaining({ modoEdicion: false, producto: jasmine.objectContaining({ codigo_barras: '999888777' }) }));
  });

  it('buscar por nombre con una sola coincidencia y Enter la elige', () => {
    c.busqueda = 'shampoo';
    c.alEscribir();
    c.alEnter();
    expect(c.elegido?.id).toBe('p2');
  });

  it('terminar: ajusta solo lo que cambió y limpia el conteo', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    escanear('7501', 8);
    escanear('7502', 3); // cuadra
    await c.aplicar();
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(8);
    expect(db.leer('Katzen/Inventario/Productos/p2/stock_actual')).toBe(3);
    const movs = Object.values(db.leer('Katzen/Inventario/Movimientos') || {}) as any[];
    expect(movs.length).toBe(1);
    expect(c.conteo.renglones.length).toBe(0);
    expect(localStorage.getItem(CLAVE_BORRADOR_CONTEO)).toBeNull();
  });

  it('si no es supervisor, no ajusta nada y lo contado se conserva', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    const avisos = spyOn((c as any).avisos, 'error').and.resolveTo();
    const inv = (c as any).inventario;
    spyOn(inv, 'importarFilas').and.rejectWith(new Error('Solo un supervisor (administrador o veterinario) puede registrar ajustes de inventario'));
    escanear('7501', 8);
    await c.aplicar();
    expect(c.conteo.renglones.length).toBe(1);
    // Spec 139 — sale como aviso (dato/permiso), no como ventana de «Error».
    expect(avisos).toHaveBeenCalledWith(jasmine.any(Error), 'aplicar conteo');
  });

  it('recupera el borrador al volver a entrar', async () => {
    escanear('7501', 5);
    const f2 = TestBed.createComponent(ConteoComponent);
    await f2.componentInstance.ngOnInit();
    expect(f2.componentInstance.conteo.renglones[0].contado).toBe(5);
  });

  it('Spec 146: sin ser administración, el código nuevo se registra en «Llegó mercancía» (sin costo ni precio)', () => {
    const ir = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    c.esAdmin = false;
    c.noEncontrado = '999';
    c.darDeAlta();
    expect(dialogo.open).not.toHaveBeenCalled();
    expect(ir).toHaveBeenCalledWith(['/admin/inventario/recibir'], { queryParams: { codigo: '999' } });
  });
});
