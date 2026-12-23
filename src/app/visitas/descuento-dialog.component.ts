import { Component, Inject } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { formatMoneyMx } from '../core/utils/periodo-filtro.util';
import {
  DescuentoAutor,
  DescuentoSolicitud,
  DescuentoTipo,
  aplicarDescuento,
  montoSinDescuento,
  quitarDescuentos,
  totalDescuento,
  validarDescuento,
} from './descuento.util';
import { VisitaLinea } from './visitas.models';
import { nombreBaseLinea, sumLineas } from './visitas.util';

export interface DescuentoDialogData {
  lineas: VisitaLinea[];
  autor: DescuentoAutor;
}

/** Spec 147 — descuento a todo el ticket o a un renglón, en porcentaje o en pesos, siempre con motivo. */
@Component({
  selector: 'app-descuento-dialog',
  templateUrl: './descuento-dialog.component.html',
  styleUrls: ['../finanzas/caja-corte-dialog.component.scss'],
})
export class DescuentoDialogComponent {
  readonly tipos: ReadonlyArray<{ id: DescuentoTipo; label: string }> = [
    { id: 'porcentaje', label: 'Porcentaje' },
    { id: 'monto', label: 'Pesos' },
  ];
  readonly porcentajes = [5, 10, 15, 20];
  form: FormGroup;
  intento = false;
  readonly lineas: VisitaLinea[];

  constructor(
    fb: FormBuilder,
    private dialogRef: MatDialogRef<DescuentoDialogComponent, VisitaLinea[] | undefined>,
    @Inject(MAT_DIALOG_DATA) private data: DescuentoDialogData
  ) {
    this.lineas = data.lineas.filter((l) => !l.fueDevuelto);
    const previo = this.lineas.find((l) => l.descuento);
    this.form = fb.group({
      lineaId: [''],
      tipo: ['porcentaje' as DescuentoTipo],
      valor: [null as number | null],
      motivo: [previo?.descuentoMotivo || ''],
    });
  }

  get tipo(): DescuentoTipo {
    return this.form.get('tipo')!.value;
  }

  get valor(): number {
    return Number(this.form.get('valor')!.value) || 0;
  }

  get hayDescuento(): boolean {
    return totalDescuento(this.lineas) > 0;
  }

  get solicitud(): DescuentoSolicitud {
    const v = this.form.getRawValue();
    return {
      tipo: v.tipo,
      valor: this.valor,
      motivo: String(v.motivo || ''),
      lineaId: v.lineaId || undefined,
    };
  }

  get error(): string | null {
    return validarDescuento(this.data.lineas, this.solicitud);
  }

  /** Cómo queda el ticket; `null` mientras no haya un valor que calcular. */
  get vista(): { antes: number; descuento: number; despues: number; bajoCosto: boolean } | null {
    if (!this.valor) return null;
    const lineas = aplicarDescuento(this.data.lineas, this.solicitud);
    return {
      antes: this.lineas.reduce((s, l) => s + montoSinDescuento(l), 0),
      descuento: totalDescuento(lineas),
      despues: sumLineas(lineas),
      bajoCosto: lineas.some((l) => !!l.descuento && Number(l.costo) > 0 && Number(l.ganancia) < 0),
    };
  }

  nombre(l: VisitaLinea): string {
    return `${nombreBaseLinea(l.descripcion)}, ${this.dinero(montoSinDescuento(l))}`;
  }

  dinero(n: number): string {
    return formatMoneyMx(n, 2);
  }

  elegirTipo(tipo: DescuentoTipo): void {
    if (tipo !== this.tipo) this.form.patchValue({ tipo, valor: null });
  }

  elegirPorcentaje(valor: number): void {
    this.form.patchValue({ tipo: 'porcentaje', valor });
  }

  aplicar(): void {
    this.intento = true;
    if (this.error) return;
    this.dialogRef.close(aplicarDescuento(this.data.lineas, this.solicitud, this.data.autor));
  }

  quitar(): void {
    this.dialogRef.close(quitarDescuentos(this.data.lineas));
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
