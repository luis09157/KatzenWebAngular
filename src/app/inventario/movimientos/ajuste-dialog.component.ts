import { Component, OnDestroy, OnInit, ViewEncapsulation} from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { Producto } from '../../shared/inventario.models';
import { Subject } from 'rxjs';
import Swal from 'sweetalert2';
import { ErrorMessagesService } from '../../core/error-messages.service';
import { LoggerService } from '../../core/logger.service';
import { LoadingService, LOADING_MESSAGES } from '../../core/loading.service';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { staffRoleIsVeterinarioOperativo } from '../../core/config/staff-role.config';
import { ProductoSelection } from '../../shared/admin/producto-picker.models';
import { AvisosService } from '../../core/avisos/avisos.service';

@Component({
  selector: 'app-ajuste-dialog',
  templateUrl: './ajuste-dialog.component.html',
  styleUrls: ['./ajuste-dialog.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class AjusteDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  ajusteForm: FormGroup;
  loading = false;
  productoSeleccionado: Producto | null = null;
  /** Supervisor ligero: administrador | doctor (spec 007). */
  puedeAjustar = false;

  motivosAjuste = [
    { valor: 'conteo_fisico', etiqueta: 'Conteo Físico' },
    { valor: 'error_registro', etiqueta: 'Error de Registro' },
    { valor: 'merma_no_registrada', etiqueta: 'Merma no Registrada' },
    { valor: 'robo', etiqueta: 'Robo' },
    { valor: 'dano', etiqueta: 'Daño/Deterioro' },
    { valor: 'otro', etiqueta: 'Otro' }
  ];

  constructor(
    private avisos: AvisosService,
    private fb: FormBuilder,
    private inventarioService: InventarioService,
    public dialogRef: MatDialogRef<AjusteDialogComponent>,
    private errorMessages: ErrorMessagesService,
    private logger: LoggerService,
    private loadingService: LoadingService,
    private authProfile: AuthProfileService
  ) {
    this.ajusteForm = this.fb.group({
      producto_id: ['', Validators.required],
      stock_fisico: [0, [Validators.required, Validators.min(0)]],
      motivo: ['conteo_fisico', Validators.required],
      observaciones: ['']
    });
  }

  ngOnInit(): void {
    this.cargarPermiso();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private async cargarPermiso(): Promise<void> {
    try {
      const role = await this.authProfile.getEffectiveStaffRole();
      this.puedeAjustar = staffRoleIsVeterinarioOperativo(role);
      if (!this.puedeAjustar) {
        await Swal.fire({
          icon: 'warning',
          title: 'Sin autorización',
          text: 'Solo un supervisor (administrador o veterinario) puede registrar ajustes de inventario',
          confirmButtonColor: '#f44336'
        });
        this.dialogRef.close(false);
      }
    } catch (error) {
      this.logger.error('Error al resolver rol para ajuste:', error);
      this.dialogRef.close(false);
    }
  }

  onProductoSeleccionado(sel: ProductoSelection): void {
    const producto = sel.producto;
    this.productoSeleccionado = producto;
    if (!producto) return;
    this.ajusteForm.patchValue({
      producto_id: producto.id,
      stock_fisico: producto.stock_actual
    });
  }

  getStockSistema(): number {
    return this.productoSeleccionado?.stock_actual || 0;
  }

  getStockFisico(): number {
    return this.ajusteForm.get('stock_fisico')?.value || 0;
  }

  getDiferencia(): number {
    return this.getStockFisico() - this.getStockSistema();
  }

  getTipoDiferencia(): 'positiva' | 'negativa' | 'sin_cambio' {
    const diferencia = this.getDiferencia();
    if (diferencia > 0) return 'positiva';
    if (diferencia < 0) return 'negativa';
    return 'sin_cambio';
  }

  getColorDiferencia(): string {
    const tipo = this.getTipoDiferencia();
    return tipo === 'positiva' ? '#4caf50' : tipo === 'negativa' ? '#f44336' : '#757575';
  }

  getIconoDiferencia(): string {
    const tipo = this.getTipoDiferencia();
    return tipo === 'positiva' ? 'arrow_upward' : tipo === 'negativa' ? 'arrow_downward' : 'remove';
  }

  async guardar(): Promise<void> {
    if (!this.puedeAjustar) {
      this.avisos.revisa('Solo un supervisor (administrador o veterinario) puede registrar ajustes', 'Sin autorización');
      return;
    }

    if (this.ajusteForm.invalid || !this.productoSeleccionado) {
      this.ajusteForm.markAllAsTouched();
      this.avisos.revisa('Completa todos los campos requeridos, incluido el motivo', 'Formulario incompleto');
      return;
    }

    const diferencia = this.getDiferencia();

    if (diferencia === 0) {
      const result = await Swal.fire({
        title: 'Sin cambios',
        text: 'El stock físico es igual al stock en sistema. ¿Deseas continuar?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
      });

      if (!result.isConfirmed) return;
    }

    if (Math.abs(diferencia) > 10) {
      const result = await Swal.fire({
        title: 'Diferencia grande',
        html: `
          <strong>Diferencia detectada: ${diferencia > 0 ? '+' : ''}${diferencia} unidades</strong><br><br>
          ¿Estás seguro de aplicar este ajuste?
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, ajustar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#f44336'
      });

      if (!result.isConfirmed) return;
    }

    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);

    try {
      const formData = this.ajusteForm.value;
      const motivoTexto = this.motivosAjuste.find(m => m.valor === formData.motivo)?.etiqueta || formData.motivo;

      await this.inventarioService.registrarAjuste(
        formData.producto_id,
        formData.stock_fisico,
        `${motivoTexto}. Diferencia: ${diferencia > 0 ? '+' : ''}${diferencia}. ${formData.observaciones || ''}`.trim(),
        formData.observaciones
      );

      Swal.fire({
        icon: 'success',
        title: 'Ajuste registrado',
        html: `
          <strong>${this.productoSeleccionado.nombre}</strong><br>
          Stock anterior: ${this.getStockSistema()} ${this.productoSeleccionado.unidad_medida}<br>
          Stock nuevo: ${this.getStockFisico()} ${this.productoSeleccionado.unidad_medida}<br>
          <span style="color:${this.getColorDiferencia()}; font-weight:bold;">
            Diferencia: ${diferencia > 0 ? '+' : ''}${diferencia}
          </span>
        `,
        timer: 3000,
        showConfirmButton: false
      });

      this.dialogRef.close(true);
    } catch (error) {
      this.logger.error('Error al registrar ajuste:', error);
      void this.avisos.error(error, 'registrar ajuste');
    } finally {
      this.loadingService.hide();
      this.loading = false;
    }
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  hasError(campo: string, error: string): boolean {
    const control = this.ajusteForm.get(campo);
    return !!(control && control.hasError(error) && (control.dirty || control.touched));
  }
}
