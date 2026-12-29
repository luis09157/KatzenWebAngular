import { Component, Inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { LOADING_MESSAGES, LoadingService } from '../../core/loading.service';
import { mostrarFalla } from '../../core/ui/mensajes';
import { EquipoService } from './equipo.service';
import {
  ESTADOS_EQUIPO,
  ESTADO_EQUIPO_LABELS,
  EquipoClinica,
  EquipoFormData,
  TIPOS_EQUIPO,
  TIPO_EQUIPO_LABELS,
  totalEquipo,
} from './equipo.util';

@Component({
  selector: 'app-equipo-dialog',
  templateUrl: './equipo-dialog.component.html',
})
export class EquipoDialogComponent {
  readonly tipos = TIPOS_EQUIPO;
  readonly tipoLabels = TIPO_EQUIPO_LABELS;
  readonly estados = ESTADOS_EQUIPO;
  readonly estadoLabels = ESTADO_EQUIPO_LABELS;
  readonly equipo?: EquipoClinica;
  readonly form: FormGroup;
  loading = false;

  constructor(
    private fb: FormBuilder,
    private equipos: EquipoService,
    private dialogRef: MatDialogRef<EquipoDialogComponent>,
    private loadingService: LoadingService,
    @Inject(MAT_DIALOG_DATA) public data: { equipo?: EquipoClinica }
  ) {
    this.equipo = data?.equipo;
    this.form = this.fb.group({
      nombre: [this.equipo?.nombre || '', [Validators.required, Validators.pattern(/\S.*\S/)]],
      tipo: [this.equipo?.tipo || 'mobiliario', Validators.required],
      estado: [this.equipo?.estado || 'en_uso', Validators.required],
      piezas: [this.equipo?.piezas ?? 1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      costo: [this.equipo?.costo ?? null, [Validators.required, Validators.min(0)]],
      fechaCompra: [this.equipo?.fechaCompra || ''],
      notas: [this.equipo?.notas || ''],
    });
  }

  get total(): number {
    const { piezas, costo } = this.form.getRawValue();
    return totalEquipo({ piezas: Number(piezas), costo: Number(costo) });
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  async guardar(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.loading) return;
    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);
    const datos = this.form.getRawValue() as EquipoFormData;
    try {
      if (this.equipo?.id) await this.equipos.actualizar(this.equipo.id, datos);
      else await this.equipos.crear(datos);
      this.dialogRef.close(true);
    } catch (error) {
      mostrarFalla(error, 'guardar el equipo');
    } finally {
      this.loading = false;
      this.loadingService.hide();
    }
  }
}
