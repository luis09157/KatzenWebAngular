import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialogRef } from '@angular/material/dialog';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { provideAdminTestStubs } from '../../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../../core/testing/rtdb-memoria';
import { ImportarInventarioDialogComponent } from './importar-inventario-dialog.component';

describe('ImportarInventarioDialogComponent (spec 133)', () => {
  let fixture: ComponentFixture<ImportarInventarioDialogComponent>;
  let c: ImportarInventarioDialogComponent;
  let db: RtdbMemoria;
  let cerrar: jasmine.Spy;

  beforeEach(async () => {
    db = new RtdbMemoria({
      Katzen: { Inventario: { Productos: { p1: { id: 'p1', codigo_barras: '7501', nombre: 'Croqueta', categoria: 'alimento', stock_actual: 10, precio_venta: 100, precio_compra: 60, activo: true } } } },
    });
    cerrar = jasmine.createSpy('close');
    await TestBed.configureTestingModule({
      imports: [ImportarInventarioDialogComponent, NoopAnimationsModule],
      providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }, { provide: MatDialogRef, useValue: { close: cerrar, disableClose: false } }],
    }).compileComponents();
    fixture = TestBed.createComponent(ImportarInventarioDialogComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const texto = () => (fixture.nativeElement as HTMLElement).textContent || '';

  it('abre en el paso 1 con las descargas y la zona para subir', () => {
    expect(c.paso).toBe('elegir');
    expect(texto()).toContain('Lista para contar');
    expect(texto()).toContain('Arrastra tu archivo');
  });

  it('un archivo sin encabezados reconocibles se queda en el paso 1 con el motivo', async () => {
    await c.leerArchivo(new File(['a,b\n1,2'], 'x.csv'));
    fixture.detectChanges();
    expect(c.paso).toBe('elegir');
    expect(texto()).toContain('encabezados');
  });

  it('revisar, importar y terminar: guarda alta y conteo', async () => {
    await c.leerArchivo(new File(['Código,Nombre,Precio,Existencia\n7501,,,4\n,Hueso grande,50,3\n,Sin precio,,1\n'], 'conteo.csv'));
    fixture.detectChanges();
    expect(c.paso).toBe('revisar');
    expect(c.plan!.resumen).toEqual(jasmine.objectContaining({ crear: 1, actualizar: 1, errores: 1 }));
    expect(texto()).toContain('Importar 2 productos');
    expect(texto()).toContain('falta el precio de venta');

    c.filtro = 'error';
    fixture.detectChanges();
    expect(c.filasVisibles.length).toBe(1);

    await c.importar();
    fixture.detectChanges();
    expect(c.paso).toBe('listo');
    expect(c.okGuardadas).toBe(2);
    expect(db.leer('Katzen/Inventario/Productos/p1/stock_actual')).toBe(4);
    expect(texto()).toContain('2 productos guardados');

    c.cerrar();
    expect(cerrar).toHaveBeenCalledWith(true);
  });

  it('pegar desde Excel (tabuladores)', () => {
    c.textoPegado = 'Clave\tCantidad\n7501\t9';
    c.usarPegado();
    expect(c.paso).toBe('revisar');
    expect(c.plan!.filas[0].existencia).toBe(9);
  });

  it('cambiar «sumar repetidos» vuelve a calcular', () => {
    c.textoPegado = 'Clave\tCantidad\n7501\t2\n7501\t3';
    c.usarPegado();
    expect(c.plan!.filas[0].existencia).toBe(5);
    c.opciones.sumarRepetidos = false;
    c.replanear();
    expect(c.plan!.resumen.errores).toBe(1);
  });

  it('no se puede cerrar mientras guarda', () => {
    c.paso = 'guardando';
    c.cerrar();
    expect(cerrar).not.toHaveBeenCalled();
  });
});
