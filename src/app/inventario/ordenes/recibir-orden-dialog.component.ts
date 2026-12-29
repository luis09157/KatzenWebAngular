import { mostrarFalla } from '../../core/ui/mensajes';
import { Component, OnInit, Inject, ViewEncapsulation } from '@angular/core';
import { FormBuilder, FormGroup, FormArray } from '@angular/forms';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { firstValueFrom, take } from 'rxjs';
import { InventarioService } from '../inventario.service';
import { OrdenCompra, Producto } from '../../shared/inventario.models';
import { CajaMovimientoDialogComponent } from '../../finanzas/caja-movimiento-dialog.component';
import { ADMIN_DIALOG_CONFIG } from '../../core/config/admin-ui.config';
import Swal from '../../core/ui/katzen-swal';
import { LoadingService, LOADING_MESSAGES } from '../../core/loading.service';
import { AvisosService } from '../../core/avisos/avisos.service';

@Component({
  selector: 'app-recibir-orden-dialog',
  templateUrl: './recibir-orden-dialog.component.html',
  styleUrls: ['./recibir-orden-dialog.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class RecibirOrdenDialogComponent implements OnInit {
  recibirForm: FormGroup;
  loading = false;
  orden: OrdenCompra;
  productos: Map<string, Producto> = new Map();

  /** Ya hay egreso vinculado: no ofrecer checkbox de nuevo. */
  get yaTieneEgresoCaja(): boolean {
    return !!this.orden.cajaMovimientoId;
  }

  constructor(
    private avisos: AvisosService,
    private fb: FormBuilder,
    private inventarioService: InventarioService,
    private dialog: MatDialog,
    public dialogRef: MatDialogRef<RecibirOrdenDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { orden: OrdenCompra },
    private loadingService: LoadingService
  ) {
    this.orden = data.orden;

    this.recibirForm = this.fb.group({
      fecha_recepcion: [new Date()],
      productos: this.fb.array([]),
      observaciones: [''],
      registrarEgresoCaja: [false],
    });
  }

  ngOnInit(): void {
    this.cargarProductos();
  }

  cargarProductos(): void {
    // Spec 155: una sola lectura. En vivo, cada entrada volvía a agregar los renglones y se podía recibir doble.
    this.inventarioService
      .getProductos()
      .pipe(take(1))
      .subscribe({
        next: (productos) => {
          productos.forEach((p) => {
            if (p.id) this.productos.set(p.id, p);
          });

          this.orden.items.forEach((p) => {
            const productoGroup = this.fb.group({
              producto_id: [p.producto_id],
              cantidad_solicitada: [p.cantidad_solicitada],
              cantidad_recibida: [p.cantidad_recibida || 0],
              cantidad_a_recibir: [p.cantidad_solicitada - (p.cantidad_recibida || 0)],
              precio_unitario: [p.precio_unitario || 0],
              // Spec 140 — lote y caducidad de lo que llega (igual que «Llegó mercancía»).
              lote_numero: [''],
              lote_fecha_caducidad: [''],
            });

            this.productosArray.push(productoGroup);
          });
        },
        error: (error) => {
          void this.avisos.error(error, 'cargar productos orden');
        },
      });
  }

  get productosArray(): FormArray {
    return this.recibirForm.get('productos') as FormArray;
  }

  getProductoNombre(productoId: string): string {
    return this.productos.get(productoId)?.nombre || 'Desconocido';
  }

  getProductoPresentacion(productoId: string): string {
    return this.productos.get(productoId)?.presentacion || '';
  }

  getProductoUnidad(productoId: string): string {
    return this.productos.get(productoId)?.unidad_medida || '';
  }

  /** Monto sugerido del egreso = Σ (cantidad_a_recibir × precio_unitario). */
  get montoEgresoSugerido(): number {
    let total = 0;
    for (const ctrl of this.productosArray.controls) {
      const qty = Number(ctrl.get('cantidad_a_recibir')?.value) || 0;
      const precio = Number(ctrl.get('precio_unitario')?.value) || 0;
      if (qty > 0) total += qty * precio;
    }
    return Math.round(total * 100) / 100;
  }

  recibirTodo(): void {
    this.productosArray.controls.forEach((control) => {
      const pendiente = control.get('cantidad_solicitada')?.value - control.get('cantidad_recibida')?.value;
      control.patchValue({ cantidad_a_recibir: pendiente });
    });
  }

  async guardar(): Promise<void> {
    const productosARecibir = this.recibirForm.value.productos.filter(
      (p: { cantidad_a_recibir: number }) => p.cantidad_a_recibir > 0
    );

    if (productosARecibir.length === 0) {
      this.avisos.revisa('Pon cuánto llegó de al menos un producto.', 'Falta la cantidad');
      return;
    }

    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);

    try {
      if (!this.orden.id) throw new Error('La orden no tiene identificador');

      await this.inventarioService.recibirOrdenCompra(
        this.orden.id,
        productosARecibir,
        this.recibirForm.value.observaciones
      );

      this.loadingService.hide();
      this.loading = false;

      const quiereEgreso = !this.yaTieneEgresoCaja && !!this.recibirForm.value.registrarEgresoCaja;

      if (quiereEgreso) {
        await this.abrirEgresoCaja(productosARecibir.length);
        this.dialogRef.close(true);
        return;
      }

      this.avisos.listo('Orden recibida', `${productosARecibir.length} producto(s) entraron al inventario.`);

      this.dialogRef.close(true);
    } catch (error) {
      void this.avisos.error(error, 'recibir orden');
      this.loadingService.hide();
      this.loading = false;
    }
  }

  private async abrirEgresoCaja(numProductos: number): Promise<void> {
    const proveedor = this.orden.proveedor || 'Proveedor';
    const monto = this.montoEgresoSugerido > 0 ? this.montoEgresoSugerido : this.orden.total;
    const ref = this.dialog.open(CajaMovimientoDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      width: '640px',
      disableClose: true,
      data: {
        tipo: 'egreso' as const,
        concepto: `OC ${this.orden.folio} · ${proveedor}`,
        monto,
        metodoPago: 'transferencia' as const,
        categoria: 'proveedores' as const,
        notas: `Recepción ${numProductos} producto(s). Forma pago OC: ${this.orden.forma_pago || '—'}`,
      },
    });

    const result = await firstValueFrom(ref.afterClosed());
    const cajaId = result?.movimientoId as string | undefined;
    if (cajaId && this.orden.id) {
      try {
        await this.inventarioService.vincularOrdenACaja(this.orden.id, cajaId, true);
      } catch (err) {
        mostrarFalla(err, 'ligar el pago con la orden', { nota: 'La mercancía y el pago sí quedaron guardados.' });
      }
    } else {
      await Swal.fire({
        icon: 'info',
        title: 'Mercancía recibida, falta el pago',
        text: 'Los productos ya están en el inventario. Registra el pago después en Finanzas.',
        confirmButtonText: 'Entendido',
      });
    }
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }
}
