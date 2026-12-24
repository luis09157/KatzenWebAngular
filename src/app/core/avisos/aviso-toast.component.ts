import { Component, Inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';
import { TipoAviso } from './avisos.util';

export interface DatosAviso {
  tipo: TipoAviso;
  titulo: string;
  mensaje?: string;
  accion?: string;
}

const ICONO: Record<TipoAviso, string> = {
  listo: 'check_circle',
  aviso: 'warning_amber',
  revisa: 'edit_note',
  conexion: 'wifi_off',
  sistema: 'report',
};

/** Spec 139 — aviso discreto abajo de la pantalla; color e icono distintos para cada tipo. */
@Component({
  selector: 'app-aviso-toast',
  standalone: true,
  imports: [NgIf, MatIconModule],
  template: `
    <div class="aviso27" [class]="'aviso27 aviso27--' + data.tipo">
      <mat-icon class="aviso27__ico" aria-hidden="true">{{ icono }}</mat-icon>
      <div class="aviso27__txt">
        <strong>{{ data.titulo }}</strong>
        <span *ngIf="data.mensaje">{{ data.mensaje }}</span>
      </div>
      <button *ngIf="data.accion" type="button" class="aviso27__accion" (click)="ref.dismissWithAction()">{{ data.accion }}</button>
      <button type="button" class="aviso27__cerrar" aria-label="Cerrar aviso" (click)="ref.dismiss()">
        <mat-icon>close</mat-icon>
      </button>
    </div>
  `,
})
export class AvisoToastComponent {
  constructor(
    @Inject(MAT_SNACK_BAR_DATA) public data: DatosAviso,
    public ref: MatSnackBarRef<AvisoToastComponent>,
  ) {}

  get icono(): string {
    return ICONO[this.data.tipo] || 'info';
  }
}
