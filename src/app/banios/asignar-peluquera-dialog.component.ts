import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { OpcionPeluquera, OpcionesPeluquera } from './asignar-peluquera.util';
import { Peluquera } from './banio-rapido.util';

export interface AsignarPeluqueraData {
  mascota: string;
  /** «Hoy 1:00 PM · Baño básico» */
  detalle: string;
  actual: Peluquera | null;
  opciones: OpcionesPeluquera;
}

/** Con quién quedó el baño; `peluquera: null` = se le quitó. Sin resultado = cerraron sin elegir. */
export interface AsignarPeluqueraResultado {
  peluquera: Peluquera | null;
}

/** Spec 157 — «¿Quién baña a Rocky?»: un toque y queda asignado. */
@Component({
  selector: 'app-asignar-peluquera-dialog',
  templateUrl: './asignar-peluquera-dialog.component.html',
  styleUrls: ['./asignar-peluquera-dialog.component.scss'],
})
export class AsignarPeluqueraDialogComponent {
  verTodas = false;

  constructor(
    private ref: MatDialogRef<AsignarPeluqueraDialogComponent, AsignarPeluqueraResultado>,
    @Inject(MAT_DIALOG_DATA) public data: AsignarPeluqueraData
  ) {}

  get visibles(): OpcionPeluquera[] {
    const { sugeridas, otras } = this.data.opciones;
    return this.verTodas ? [...sugeridas, ...otras] : sugeridas;
  }

  esActual(o: Peluquera): boolean {
    const a = this.data.actual;
    return !!a && (a.id ? a.id === o.id : a.nombre === o.nombre);
  }

  inicial(nombre: string): string {
    return nombre.charAt(0).toUpperCase();
  }

  elegir(o: OpcionPeluquera): void {
    this.ref.close({ peluquera: { id: o.id, nombre: o.nombre } });
  }

  quitar(): void {
    this.ref.close({ peluquera: null });
  }

  cerrar(): void {
    this.ref.close();
  }
}
