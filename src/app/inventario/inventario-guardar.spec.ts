import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import Swal from 'sweetalert2';
import { provideAdminTestStubs } from '../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../core/testing/rtdb-memoria';
import { InventarioService } from './inventario.service';
import { ProductoDialogComponent } from './productos/producto-dialog.component';

const PRODUCTO = {
  id: 'p1',
  codigo_barras: '7501',
  nombre: 'Croqueta',
  descripcion: 'Adulto',
  categoria: 'alimento',
  subcategoria: 'seco',
  marca: 'Marca X',
  presentacion: '2 kg',
  unidad_medida: 'pieza',
  stock_actual: 7,
  stock_inicial: 12,
  stock_minimo: 1,
  stock_maximo: 30,
  punto_reorden: 3,
  ubicacion_almacen: 'A1',
  requiere_refrigeracion: false,
  fecha_caducidad_alerta_dias: 30,
  precio_compra: 50,
  precio_venta: 90,
  iva_aplicable: true,
  tasa_iva: 16,
  margen_ganancia: 80,
  proveedor_principal_id: 'prov1',
  requiere_receta: false,
  controlado: false,
  pdvCodigo: 'CROQ2',
  campoDeLaApp: 'se conserva',
  activo: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};
const RUTA = 'Katzen/Inventario/Productos/p1';

describe('Inventario: guardar sin undefined (spec 127)', () => {
  let db: RtdbMemoria;

  beforeEach(() => {
    db = new RtdbMemoria({ Katzen: { Inventario: { Productos: { p1: PRODUCTO } } } });
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    TestBed.configureTestingModule({
      declarations: [ProductoDialogComponent],
      imports: [ReactiveFormsModule],
      providers: [
        ...provideAdminTestStubs(),
        { provide: AngularFireDatabase, useValue: db.angularFire() },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: MAT_DIALOG_DATA, useValue: { producto: { ...PRODUCTO }, modoEdicion: true } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideTemplate(ProductoDialogComponent, '');
  });

  const movimientos = () => Object.values((db.leer('Katzen/Inventario/Movimientos') || {}) as Record<string, any>);

  it('«Llegó mercancía» sin orden de compra sube la existencia y guarda el movimiento', async () => {
    await TestBed.inject(InventarioService).registrarEntrada('p1', 5, 50, 'Compra', undefined, undefined);
    expect(db.leer(`${RUTA}/stock_actual`)).toBe(12);
    expect(movimientos().length).toBe(1);
    expect(movimientos()[0]).toEqual(
      jasmine.objectContaining({ tipo: 'entrada', cantidad: 5, cantidad_anterior: 7, cantidad_nueva: 12 })
    );
  });

  it('si el movimiento no se guarda, la existencia queda como estaba', async () => {
    db.fallarAlEscribir = /Inventario\/Movimientos/;
    const inventario = TestBed.inject(InventarioService);
    await expectAsync(inventario.registrarEntrada('p1', 5, 50, 'Compra', 'oc-1')).toBeRejected();
    await expectAsync(inventario.registrarSalida('p1', 2, 'venta_directa')).toBeRejected();
    expect(db.leer(`${RUTA}/stock_actual`)).toBe(7);
    expect(movimientos().length).toBe(0);
  });

  it('editar un producto completo cambia solo lo editado; existencias intactas', async () => {
    const fixture = TestBed.createComponent(ProductoDialogComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.productoForm.patchValue({ nombre: 'Croqueta nueva' });
    await (c as any).guardar();
    const { updated_at: _a, ...despues } = db.leer(RUTA);
    const { updated_at: _b, ...antes } = PRODUCTO;
    expect(despues).toEqual({ ...antes, nombre: 'Croqueta nueva' });
  });
});
