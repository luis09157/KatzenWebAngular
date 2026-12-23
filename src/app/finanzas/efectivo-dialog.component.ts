import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { ErrorMessagesService } from '../core/error-messages.service';
import { formatMoneyMx } from '../core/utils/periodo-filtro.util';
import { efectivoEnCaja, movimientosPendientesDeCorte } from './caja-corte.util';
import {
  CAJA_CATEGORIA_LABELS,
  CAJA_CATEGORIAS_EGRESO,
  CajaCategoria,
  CajaCorte,
  CajaEfectivo,
  CajaMovimiento,
} from './caja.models';
import { CajaService } from './caja.service';

export type EfectivoAccion = 'gasto' | 'retiro' | 'entrada';

/** Un renglón de «Lo de hoy»: gasto, retiro o cambio que se metió. */
export interface EfectivoRenglon {
  id: string;
  titulo: string;
  detalle: string;
  monto: string;
  creado: string;
  efectivo?: CajaEfectivo;
  gasto?: CajaMovimiento;
}

/**
 * Spec 147 — «Sacar efectivo»: pagar un gasto con la caja, retirar para el dueño o el banco, o meter
 * cambio. El gasto es un egreso de siempre (sale en Finanzas); retiro y cambio no son gasto ni ingreso.
 */
@Component({
  selector: 'app-efectivo-dialog',
  templateUrl: './efectivo-dialog.component.html',
  styleUrls: ['./caja-corte-dialog.component.scss'],
})
export class EfectivoDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  readonly acciones: ReadonlyArray<{ id: EfectivoAccion; label: string }> = [
    { id: 'gasto', label: 'Pagar un gasto' },
    { id: 'retiro', label: 'Retirar dinero' },
    { id: 'entrada', label: 'Meter cambio' },
  ];
  readonly categorias = CAJA_CATEGORIAS_EGRESO;
  readonly categoriaLabels = CAJA_CATEGORIA_LABELS;
  form: FormGroup;
  guardando = false;
  /** `null` mientras se lee la caja o si no se pudo leer. */
  enCaja: number | null = null;
  renglones: EfectivoRenglon[] = [];

  constructor(
    fb: FormBuilder,
    private caja: CajaService,
    private errores: ErrorMessagesService,
    private dialogRef: MatDialogRef<EfectivoDialogComponent>
  ) {
    this.form = fb.group({
      accion: ['gasto' as EfectivoAccion],
      monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
      motivo: ['', [Validators.required, Validators.pattern(/\S.*\S.*\S/)]],
      categoria: ['operativo' as CajaCategoria],
    });
  }

  ngOnInit(): void {
    const hoy = this.caja.hoyLocalIsoDate();
    combineLatest([
      this.caja.getMovimientos(),
      this.caja.getEfectivoDelDia(hoy),
      this.caja.getCortes(),
      this.caja.getTurno(hoy),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ([movimientos, efectivo, cortes, turno]) => {
          this.enCaja = efectivoEnCaja({ movimientos, efectivo, cortes, fecha: hoy, fondoTurno: turno?.fondoInicial });
          this.renglones = this.armarRenglones(movimientos, efectivo, cortes, hoy);
        },
        error: () => (this.enCaja = null),
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get accion(): EfectivoAccion {
    return this.form.get('accion')!.value;
  }

  get etiquetaMotivo(): string {
    if (this.accion === 'gasto') return '¿Qué se pagó?';
    return this.accion === 'retiro' ? '¿Para quién o para qué?' : '¿De dónde viene?';
  }

  get ejemploMotivo(): string {
    if (this.accion === 'gasto') return 'Ej. Garrafones de agua';
    return this.accion === 'retiro' ? 'Ej. Depósito al banco' : 'Ej. Cambio para empezar el día';
  }

  get textoGuardar(): string {
    const monto = Number(this.form.get('monto')!.value) || 0;
    const verbo = this.accion === 'entrada' ? 'Meter' : 'Sacar';
    return monto > 0 ? `${verbo} ${this.dinero(monto)}` : verbo;
  }

  elegir(accion: EfectivoAccion): void {
    this.form.patchValue({ accion });
  }

  dinero(n: number): string {
    return formatMoneyMx(n, 2);
  }

  cerrar(): void {
    this.dialogRef.close();
  }

  async guardar(): Promise<void> {
    if (this.guardando) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const monto = Math.round(Number(v.monto) * 100) / 100;
    const accion = v.accion as EfectivoAccion;
    this.guardando = true;
    try {
      if (accion !== 'entrada' && this.enCaja != null && monto > this.enCaja) {
        const conf = await Swal.fire({
          icon: 'warning',
          title: 'Es más de lo que hay',
          text: `Según lo registrado, en la caja hay ${this.dinero(this.enCaja)}. ¿Registrar la salida de ${this.dinero(monto)} de todos modos?`,
          showCancelButton: true,
          confirmButtonText: 'Sí, registrar',
          cancelButtonText: 'Corregir',
        });
        if (!conf.isConfirmed) return;
      }
      if (accion === 'gasto') {
        await this.caja.crearMovimiento({
          tipo: 'egreso',
          monto,
          metodoPago: 'efectivo',
          ivaDeclarado: false,
          concepto: String(v.motivo).trim(),
          fecha: this.caja.hoyLocalIsoDate(),
          categoria: v.categoria,
        });
      } else {
        await this.caja.registrarEfectivo({ tipo: accion, monto, motivo: v.motivo });
      }
      this.dialogRef.close({ saved: true });
      void Swal.fire({
        icon: 'success',
        title: accion === 'entrada' ? 'Efectivo agregado' : 'Salida registrada',
        text: `${this.dinero(monto)} · ${String(v.motivo).trim()}`,
        timer: 2200,
        showConfirmButton: false,
      });
    } catch (e) {
      Swal.fire('No se guardó', this.errores.getUserMessage(e, 'registrar el efectivo'), 'error');
    } finally {
      this.guardando = false;
    }
  }

  async borrar(r: EfectivoRenglon): Promise<void> {
    const conf = await Swal.fire({
      icon: 'question',
      title: '¿Borrar este registro?',
      text: `${r.titulo}: ${r.detalle}, ${r.monto}`,
      showCancelButton: true,
      confirmButtonText: 'Borrar',
      cancelButtonText: 'Dejarlo',
    });
    if (!conf.isConfirmed) return;
    try {
      if (r.efectivo) await this.caja.borrarEfectivo(r.efectivo);
      else await this.caja.bajaLogicaMovimiento(r.id);
    } catch (e) {
      Swal.fire('No se borró', this.errores.getUserMessage(e, 'borrar el registro'), 'error');
    }
  }

  /** Solo lo que aún no entra en un corte: lo demás ya se contó y no se toca. */
  private armarRenglones(
    movimientos: CajaMovimiento[],
    efectivo: CajaEfectivo[],
    cortes: CajaCorte[],
    hoy: string
  ): EfectivoRenglon[] {
    const gastos = movimientosPendientesDeCorte(movimientos, cortes, hoy)
      .filter((m) => m.tipo === 'egreso' && m.metodoPago === 'efectivo' && !m.visitaId)
      .map((m) => ({
        id: m.id!,
        titulo: 'Gasto',
        detalle: m.concepto,
        monto: `− ${this.dinero(m.monto)}`,
        creado: m.createdAt,
        gasto: m,
      }));
    const otros = movimientosPendientesDeCorte(efectivo, cortes, hoy).map((e) => ({
      id: e.id!,
      titulo: e.tipo === 'retiro' ? 'Retiro' : 'Cambio',
      detalle: e.motivo,
      monto: `${e.tipo === 'retiro' ? '−' : '+'} ${this.dinero(e.monto)}`,
      creado: e.createdAt,
      efectivo: e,
    }));
    return [...gastos, ...otros].sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
  }
}
