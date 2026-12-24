import { Component, OnDestroy, OnInit, ViewEncapsulation} from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { Producto, Proveedor } from '../../shared/inventario.models';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AvisosService } from '../../core/avisos/avisos.service';
import { aUnidadDeUso, contenidoPorPresentacion, minimoCantidad, nombreUnidad, pasoCantidad, redondearCantidad, textoExistencia } from '../inventario-unidades.util';
import { ErrorMessagesService } from '../../core/error-messages.service';
import { LoggerService } from '../../core/logger.service';
import { ProductoSelection } from '../../shared/admin/producto-picker.models';

@Component({
  selector: 'app-entrada-dialog',
  templateUrl: './entrada-dialog.component.html',
  styleUrls: ['./entrada-dialog.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class EntradaDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  entradaForm: FormGroup;
  loading = false;
  proveedores: Proveedor[] = [];
  productoSeleccionado: Producto | null = null;

  constructor(
    private fb: FormBuilder,
    private inventarioService: InventarioService,
    public dialogRef: MatDialogRef<EntradaDialogComponent>,
    private errorMessages: ErrorMessagesService,
    private logger: LoggerService,
    private avisos: AvisosService
  ) {
    this.entradaForm = this.fb.group({
      producto_id: ['', Validators.required],
      cantidad: [1, [Validators.required, Validators.min(0.001)]],
      /** Spec 139 — capturar en frascos/cajas (se convierte a la unidad de uso). */
      en_presentacion: [false],
      costo_unitario: [0, [Validators.required, Validators.min(0)]],
      lote_numero: [''],
      lote_fecha_caducidad: [''],
      proveedor_id: [''],
      numero_factura: [''],
      observaciones: ['']
    });
  }

  ngOnInit(): void {
    this.cargarDatos();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  cargarDatos(): void {
    this.inventarioService.getProveedores().pipe(takeUntil(this.destroy$)).subscribe({
      next: (proveedores) => { this.proveedores = proveedores; },
      error: (error) => {
        this.logger.error('Error al cargar proveedores:', error);
        void this.avisos.error(error, 'cargar proveedores');
      }
    });
  }

  onProductoSeleccionado(sel: ProductoSelection): void {
    const producto = sel.producto;
    this.productoSeleccionado = producto;
    if (!producto) return;
    const enPres = contenidoPorPresentacion(producto) > 1;
    this.entradaForm.patchValue({
      producto_id: producto.id,
      en_presentacion: enPres,
      costo_unitario: redondearCantidad((Number(producto.precio_compra) || 0) * (enPres ? contenidoPorPresentacion(producto) : 1)),
      proveedor_id: producto.proveedor_principal_id
    });
    this.ajustarValidadorCantidad();
  }

  /** Spec 139 — piezas enteras; ml, g y tabletas aceptan fracciones. */
  ajustarValidadorCantidad(): void {
    const ctrl = this.entradaForm.get('cantidad');
    ctrl?.setValidators([Validators.required, Validators.min(minimoCantidad(this.unidadCaptura))]);
    ctrl?.updateValueAndValidity();
  }

  cambiarCaptura(enPresentacion: boolean): void {
    if (!this.productoSeleccionado) return;
    const c = contenidoPorPresentacion(this.productoSeleccionado);
    const costo = Number(this.entradaForm.get('costo_unitario')?.value) || 0;
    this.entradaForm.patchValue({
      en_presentacion: enPresentacion,
      costo_unitario: redondearCantidad(enPresentacion ? costo * c : costo / c),
    });
    this.ajustarValidadorCantidad();
  }

  get tienePresentacion(): boolean {
    return contenidoPorPresentacion(this.productoSeleccionado) > 1;
  }

  get enPresentacion(): boolean {
    return this.tienePresentacion && !!this.entradaForm.get('en_presentacion')?.value;
  }

  /** Unidad en la que se está capturando (frasco o ml). */
  get unidadCaptura(): string {
    const p = this.productoSeleccionado;
    return this.enPresentacion ? String(p?.unidad_compra || '') : String(p?.unidad_medida || '');
  }

  get nombreCompraPlural(): string {
    return nombreUnidad(this.productoSeleccionado?.unidad_compra);
  }

  get nombreUsoPlural(): string {
    return nombreUnidad(this.productoSeleccionado?.unidad_medida);
  }

  get nombreCaptura(): string {
    return nombreUnidad(this.unidadCaptura);
  }

  get pasoCaptura(): number {
    return this.enPresentacion ? 1 : pasoCantidad(this.unidadCaptura);
  }

  get existenciaTexto(): string {
    return this.productoSeleccionado ? textoExistencia(this.productoSeleccionado.stock_actual, this.productoSeleccionado) : '';
  }

  /** «Entran 500 ml» cuando se captura en frascos. */
  get conversionTexto(): string {
    if (!this.enPresentacion || !this.productoSeleccionado) return '';
    const n = Number(this.entradaForm.get('cantidad')?.value) || 0;
    const uso = aUnidadDeUso(n, true, this.productoSeleccionado);
    return n > 0 ? `Entran ${uso} ${nombreUnidad(this.productoSeleccionado.unidad_medida, uso)}` : '';
  }

  calcularTotal(): number {
    const cantidad = Number(this.entradaForm.get('cantidad')?.value) || 0;
    const costoUnitario = Number(this.entradaForm.get('costo_unitario')?.value) || 0;
    return Math.round(cantidad * costoUnitario * 100) / 100;
  }

  async guardar(): Promise<void> {
    if (!this.productoSeleccionado) {
      this.avisos.revisa('Elige el producto que llegó.');
      return;
    }
    if (this.entradaForm.invalid) {
      this.entradaForm.markAllAsTouched();
      this.avisos.revisa(`Pon cuántos ${this.nombreCaptura} llegaron (mayor a cero).`);
      return;
    }

    this.loading = true;

    try {
      const formData = this.entradaForm.value;
      const p = this.productoSeleccionado;
      // Spec 139 — se guarda en la unidad de uso (5 frascos de 100 ml → 500 ml).
      const cantidadUso = aUnidadDeUso(Number(formData.cantidad), this.enPresentacion, p);
      const costoUso = this.enPresentacion
        ? redondearCantidad((Number(formData.costo_unitario) || 0) / contenidoPorPresentacion(p))
        : Number(formData.costo_unitario) || 0;

      await this.inventarioService.registrarEntrada(
        formData.producto_id,
        cantidadUso,
        costoUso,
        `Entrada de producto. ${formData.observaciones || ''}`.trim(),
        undefined, // orden_compra_id
        formData.observaciones,
        {
          lote_numero: formData.lote_numero,
          lote_fecha_caducidad: formData.lote_fecha_caducidad,
          proveedor_id: formData.proveedor_id,
          numero_factura: formData.numero_factura,
        }
      );

      this.avisos.listo(
        'Mercancía registrada',
        `${p.nombre}: +${cantidadUso} ${nombreUnidad(p.unidad_medida, cantidadUso)}${formData.lote_numero ? ' · lote ' + formData.lote_numero : ''}`
      );

      this.dialogRef.close(true);
    } catch (error) {
      this.logger.error('Error al registrar entrada', error);
      void this.avisos.error(error, 'registrar entrada', () => this.guardar());
    } finally {
      this.loading = false;
    }
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  hasError(campo: string, error: string): boolean {
    const control = this.entradaForm.get(campo);
    return !!(control && control.hasError(error) && (control.dirty || control.touched));
  }
}

