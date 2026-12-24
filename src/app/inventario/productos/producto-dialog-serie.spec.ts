import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import Swal from 'sweetalert2';
import { provideAdminTestStubs } from '../../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../../core/testing/rtdb-memoria';
import { ProductoDialogComponent } from './producto-dialog.component';

describe('Producto: guardar y agregar otro (spec 133)', () => {
  let db: RtdbMemoria;
  let close: jasmine.Spy;

  beforeEach(() => {
    db = new RtdbMemoria({ Katzen: { Inventario: { Productos: {} } } });
    close = jasmine.createSpy('close');
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    TestBed.configureTestingModule({
      declarations: [ProductoDialogComponent],
      imports: [ReactiveFormsModule],
      providers: [
        ...provideAdminTestStubs(),
        { provide: AngularFireDatabase, useValue: db.angularFire() },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { modoEdicion: false } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideTemplate(ProductoDialogComponent, '');
  });

  const llenar = (c: ProductoDialogComponent, nombre: string) =>
    c.productoForm.patchValue({ nombre, categoria: 'alimento', precio_compra: 50, precio_venta: 90, stock_inicial: 3, stock_minimo: 1, stock_maximo: 10 });

  it('guarda, se queda abierto con la misma categoría y el siguiente sale limpio', async () => {
    const f = TestBed.createComponent(ProductoDialogComponent);
    const c = f.componentInstance;
    llenar(c, 'Croqueta uno');
    const codigo1 = c.productoForm.get('codigo_barras')!.value;
    await c.guardar(true);
    expect(close).not.toHaveBeenCalled();
    expect(c.creadosEnSerie).toBe(1);
    expect(c.productoForm.get('nombre')!.value).toBe('');
    expect(c.productoForm.get('categoria')!.value).toBe('alimento');
    expect(c.productoForm.get('codigo_barras')!.value).not.toBe(codigo1);

    llenar(c, 'Croqueta dos');
    await c.guardar(true);
    const productos = Object.values(db.leer('Katzen/Inventario/Productos')) as any[];
    expect(productos.map((p) => p.nombre).sort()).toEqual(['Croqueta dos', 'Croqueta uno']);
    expect(productos.every((p) => p.stock_actual === 3)).toBeTrue();
    expect(Object.keys(db.leer('Katzen/Inventario/Movimientos')).length).toBe(2);

    c.cancelar();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('«Guardar» normal sigue cerrando', async () => {
    const c = TestBed.createComponent(ProductoDialogComponent).componentInstance;
    llenar(c, 'Hueso');
    await c.guardar();
    expect(close).toHaveBeenCalledWith(true);
  });
});
