import { Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { startWith, switchMap, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { ErrorMessagesService } from '../core/error-messages.service';
import { LoadingService, LOADING_MESSAGES } from '../core/loading.service';
import { formatMoneyMx } from '../core/utils/periodo-filtro.util';
import { roundMoney } from '../visitas/visitas.util';
import { ADMIN_DIALOG_CONFIG } from '../core/config/admin-ui.config';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { imprimirDocumentoHtml } from '../visitas/ticket-digital.util';
import { Visita } from '../visitas/visitas.models';
import { VisitasService } from '../visitas/visitas.service';
import { CajaCorte, CajaEfectivo, CajaMovimiento } from './caja.models';
import { CajaService } from './caja.service';
import {
  ResumenCorte,
  calcularCorteCaja,
  cortesDelDia,
  descuentosDelCorte,
  efectivoNeto,
  fondoParaCorte,
  fondoSiguienteTrasRetiro,
  movimientosPendientesDeCorte,
  resumenDelCorte,
  sumarEfectivo,
  ticketsDelCorte,
} from './caja-corte.util';
import { CortesAnterioresDialogComponent } from './cortes-anteriores-dialog.component';
import { documentoCorte80, textoDiferencia } from './corte-impreso.util';

/**
 * Corte de caja (064/071) — mejoras 2026-10-26:
 * - Guarda con Notas vacías (antes Firebase rechazaba `notas: undefined`).
 * - Día sin ventas: contado 0 cuadra y se guarda.
 * - Si el día ya tiene corte → corte complementario de lo cobrado después.
 * - Retiro de efectivo: lo que queda es el fondo del siguiente corte.
 * - La diferencia se muestra hasta que se escribe lo contado.
 * Spec 147: total por método, terminal y banco, entradas y retiros del día, descuentos e impresión.
 */
@Component({
  selector: 'app-caja-corte-dialog',
  templateUrl: './caja-corte-dialog.component.html',
  styleUrls: ['./caja-corte-dialog.component.scss'],
})
export class CajaCorteDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  form: FormGroup;
  loading = false;
  cargandoDia = false;
  esperado = 0;
  diferencia = 0;
  cuadrado = false;
  ingresosEfectivo = 0;
  egresosEfectivo = 0;
  /** Movimientos (todos los métodos) que entran en este corte. */
  movimientosDelCorte = 0;
  /** Cortes ya guardados ese día (si hay → complementario). */
  cortesPrevios: CajaCorte[] = [];
  private cortes: CajaCorte[] = [];
  resumen: ResumenCorte = resumenDelCorte([]);
  entradasEfectivo = 0;
  salidasEfectivo = 0;
  descuentos = 0;
  /** Si no se pudo leer la caja completa, el corte saldría mal: no se deja guardar. */
  errorCarga = false;
  /** Solo quien autoriza la caja ve los cortes de otros días. */
  puedeVerCortes = false;
  /** Se mantienen al día: puede entrar un cobro mientras se cuenta el dinero. */
  private movimientos: CajaMovimiento[] = [];
  private efectivo: CajaEfectivo[] = [];
  private readonly tickets = new Map<string, Visita | null>();

  constructor(
    private fb: FormBuilder,
    private caja: CajaService,
    private loadingService: LoadingService,
    private errorMessages: ErrorMessagesService,
    private dialogRef: MatDialogRef<CajaCorteDialogComponent>,
    private dialog: MatDialog,
    private auth: AuthProfileService,
    private visitas: VisitasService,
    @Inject(MAT_DIALOG_DATA) public data: { fecha: string; movimientos: CajaMovimiento[]; fondoInicial?: number }
  ) {
    const fecha = data?.fecha || this.caja.hoyLocalIsoDate();
    this.form = this.fb.group({
      fecha: [fecha, Validators.required],
      fondoInicial: [Number(data?.fondoInicial) || 0, [Validators.required, Validators.min(0)]],
      efectivoContado: [null, [Validators.required, Validators.min(0)]],
      retiroEfectivo: [0, [Validators.min(0)]],
      contadoTarjeta: [null as number | null, [Validators.min(0)]],
      contadoTransferencia: [null as number | null, [Validators.min(0)]],
      notas: [''],
    });
  }

  ngOnInit(): void {
    this.movimientos = this.data?.movimientos || [];
    void this.auth.puedeAutorizarCaja().then((si) => (this.puedeVerCortes = si));
    this.caja
      .getMovimientos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (movs) => {
          this.movimientos = movs;
          this.recalc();
        },
        error: () => (this.errorCarga = true),
      });
    this.form
      .get('fecha')!
      .valueChanges.pipe(
        startWith(this.fecha),
        switchMap(() => this.caja.getEfectivoDelDia(this.fecha)),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: (lista) => {
          this.efectivo = lista;
          this.recalc();
        },
        error: () => (this.errorCarga = true),
      });
    this.form.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => this.recalc());
    this.form
      .get('fecha')
      ?.valueChanges.pipe(takeUntil(this.destroy$))
      .subscribe(() => void this.cargarDia());
    void this.cargarDia();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get fecha(): string {
    return String(this.form.get('fecha')?.value || this.caja.hoyLocalIsoDate()).slice(0, 10);
  }

  get complementario(): boolean {
    return this.cortesPrevios.length > 0;
  }

  get ultimoCortePrevio(): CajaCorte | null {
    return this.cortesPrevios.length ? this.cortesPrevios[this.cortesPrevios.length - 1] : null;
  }

  /** Hasta escribir lo contado no se muestra «cuadrada» ni diferencia. */
  get contadoCapturado(): boolean {
    const v = this.form.get('efectivoContado')?.value;
    return v !== null && v !== '' && v !== undefined && !Number.isNaN(Number(v));
  }

  get fondoSiguiente(): number {
    return fondoSiguienteTrasRetiro(
      Number(this.form.get('efectivoContado')?.value) || 0,
      Number(this.form.get('retiroEfectivo')?.value) || 0
    );
  }

  get retiroMayorQueContado(): boolean {
    return (
      (Number(this.form.get('retiroEfectivo')?.value) || 0) > (Number(this.form.get('efectivoContado')?.value) || 0)
    );
  }

  /** Complementario sin nada nuevo que contar: no tiene caso guardar. */
  get sinNadaQueCortar(): boolean {
    return this.complementario && this.movimientosDelCorte === 0 && !this.entradasEfectivo && !this.salidasEfectivo;
  }

  horaCorte(c: CajaCorte | null): string {
    if (!c?.createdAt) return '';
    const d = new Date(c.createdAt);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  private async cargarDia(): Promise<void> {
    const fecha = this.fecha;
    this.cargandoDia = true;
    try {
      const [turno, cortes] = await Promise.all([this.caja.getTurnoOnce(fecha), this.caja.getCortesOnce()]);
      this.cortes = cortes || [];
      this.cortesPrevios = cortesDelDia(this.cortes, fecha);
      const fondo = fondoParaCorte(
        this.cortes,
        fecha,
        turno?.fondoInicial ?? (Number(this.data?.fondoInicial) || null)
      );
      this.form.patchValue({ fondoInicial: fondo }, { emitEvent: false });
      this.form.get('fondoInicial')?.markAsPristine();
    } catch {
      this.cortesPrevios = [];
    } finally {
      this.cargandoDia = false;
      this.recalc();
    }
  }

  private get movimientosPendientes(): CajaMovimiento[] {
    return movimientosPendientesDeCorte(this.movimientos, this.cortes, this.fecha);
  }

  private recalc(): void {
    const pendientes = this.movimientosPendientes;
    this.movimientosDelCorte = pendientes.length;
    const neto = efectivoNeto(pendientes);
    this.ingresosEfectivo = neto.ingresos;
    this.egresosEfectivo = neto.egresos;
    this.resumen = resumenDelCorte(pendientes);
    const ef = sumarEfectivo(movimientosPendientesDeCorte(this.efectivo, this.cortes, this.fecha));
    this.entradasEfectivo = ef.entradas;
    this.salidasEfectivo = ef.salidas;
    const r = calcularCorteCaja({
      fondoInicial: Number(this.form.get('fondoInicial')?.value) || 0,
      ingresosEfectivo: neto.ingresos,
      egresosEfectivo: neto.egresos,
      entradasEfectivo: ef.entradas,
      salidasEfectivo: ef.salidas,
      efectivoContado: Number(this.form.get('efectivoContado')?.value) || 0,
    });
    this.esperado = r.esperado;
    this.diferencia = r.diferencia;
    this.cuadrado = r.cuadrado;
    void this.cargarDescuentos();
  }

  /** Lee solo los tickets cobrados en este corte (una vez cada uno) para sumar sus descuentos. */
  private async cargarDescuentos(): Promise<void> {
    const ids = ticketsDelCorte(this.movimientosPendientes);
    try {
      const nuevos = ids.filter((id) => !this.tickets.has(id));
      const leidos = await Promise.all(nuevos.map((id) => this.visitas.getVisita(id)));
      nuevos.forEach((id, i) => this.tickets.set(id, leidos[i]));
    } catch {
      /* El descuento es informativo: si un ticket no se puede leer, el corte sigue. */
    }
    const pendientes = this.movimientosPendientes;
    this.descuentos = descuentosDelCorte(
      ticketsDelCorte(pendientes).map((id) => this.tickets.get(id)),
      pendientes
    );
  }

  /** `null` = no se revisó (campo vacío). */
  private contado(campo: 'contadoTarjeta' | 'contadoTransferencia'): number | null {
    const v = this.form.get(campo)?.value;
    return v === null || v === undefined || v === '' ? null : Number(v) || 0;
  }

  get diferenciaTarjeta(): number | null {
    const c = this.contado('contadoTarjeta');
    return c == null ? null : roundMoney(c - this.resumen.tarjeta.esperado);
  }

  get diferenciaTransferencia(): number | null {
    const c = this.contado('contadoTransferencia');
    return c == null ? null : roundMoney(c - this.resumen.transferencia.esperado);
  }

  readonly textoDiferencia = textoDiferencia;

  verCortesAnteriores(): void {
    this.dialog.open(CortesAnterioresDialogComponent, { ...ADMIN_DIALOG_CONFIG, width: '560px' });
  }

  formatMoney(n: number): string {
    return formatMoneyMx(n, 2);
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  async guardar(): Promise<void> {
    if (this.form.invalid || this.retiroMayorQueContado) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.sinNadaQueCortar) {
      Swal.fire('Sin movimientos nuevos', 'No entró ni salió dinero después del último corte de este día.', 'info');
      return;
    }
    this.recalc();
    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);
    let guardado: CajaCorte | null = null;
    try {
      await this.cargarDescuentos();
      const v = this.form.getRawValue();
      const retiro = Number(v.retiroEfectivo) || 0;
      const previo = this.ultimoCortePrevio;
      const m = this.resumen;
      guardado = await this.caja.guardarCorte({
        fecha: this.fecha,
        fondoInicial: Number(v.fondoInicial) || 0,
        ingresosEfectivo: this.ingresosEfectivo,
        egresosEfectivo: this.egresosEfectivo,
        esperado: this.esperado,
        efectivoContado: Number(v.efectivoContado) || 0,
        diferencia: this.diferencia,
        cuadrado: this.cuadrado,
        notas: String(v.notas || '').trim() || undefined,
        retiroEfectivo: retiro > 0 ? retiro : undefined,
        fondoSiguiente: this.fondoSiguiente,
        complementario: previo ? true : undefined,
        desdeCreatedAt: previo?.createdAt || undefined,
        entradasEfectivo: this.entradasEfectivo || undefined,
        salidasEfectivo: this.salidasEfectivo || undefined,
        cobradoEfectivo: m.efectivo.cobrado,
        cobradoTarjeta: m.tarjeta.cobrado,
        cobradoTransferencia: m.transferencia.cobrado,
        totalCobrado: m.totalCobrado,
        tickets: m.tickets,
        descuentos: this.descuentos,
        devoluciones: m.devoluciones,
        gastos: m.gastos,
        esperadoTarjeta: m.tarjeta.esperado,
        esperadoTransferencia: m.transferencia.esperado,
        contadoTarjeta: this.contado('contadoTarjeta') ?? undefined,
        contadoTransferencia: this.contado('contadoTransferencia') ?? undefined,
        diferenciaTarjeta: this.diferenciaTarjeta ?? undefined,
        diferenciaTransferencia: this.diferenciaTransferencia ?? undefined,
      });
      this.dialogRef.close({ saved: true });
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'guardar corte de caja'), 'error');
    } finally {
      this.loading = false;
      this.loadingService.hide();
    }
    // Fuera del «Guardando…»: el corte ya quedó y este aviso espera a la persona.
    if (guardado) await this.ofrecerImprimir(guardado);
  }

  private async ofrecerImprimir(corte: CajaCorte): Promise<void> {
    const queda = `Quedan ${this.formatMoney(corte.fondoSiguiente || 0)} en caja para el siguiente turno.`;
    const r = await Swal.fire({
      icon: corte.cuadrado ? 'success' : 'info',
      title: corte.cuadrado ? 'Caja cuadrada' : textoDiferencia(corte.diferencia),
      text: `El corte quedó guardado. ${queda}`,
      showCancelButton: true,
      confirmButtonText: 'Imprimir corte',
      cancelButtonText: 'Cerrar',
    });
    if (r.isConfirmed) imprimirDocumentoHtml(documentoCorte80(corte));
  }
}
