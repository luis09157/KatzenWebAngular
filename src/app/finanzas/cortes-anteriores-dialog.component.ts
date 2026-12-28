import { mostrarFalla } from '../core/ui/mensajes';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from '../core/ui/katzen-swal';
import { ErrorMessagesService } from '../core/error-messages.service';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { formatMoneyMx } from '../core/utils/periodo-filtro.util';
import { imprimirDocumentoHtml } from '../visitas/ticket-digital.util';
import { puedeAnularCorte } from './caja-corte.util';
import { CajaCorte } from './caja.models';
import { CajaService } from './caja.service';
import { CorteSeccion, documentoCorte80, seccionesCorte, textoDiferencia, tituloCorte } from './corte-impreso.util';

const CORTES_POR_PAGINA = 30;

/** Spec 147 — consultar, volver a imprimir y anular cortes. */
@Component({
  selector: 'app-cortes-anteriores-dialog',
  templateUrl: './cortes-anteriores-dialog.component.html',
  styleUrls: ['./caja-corte-dialog.component.scss'],
})
export class CortesAnterioresDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  cargando = true;
  error = '';
  cortes: CajaCorte[] = [];
  visibles = CORTES_POR_PAGINA;
  abiertoId = '';
  secciones: CorteSeccion[] = [];
  autoriza = false;
  anulando = false;

  readonly titulo = tituloCorte;
  readonly diferencia = textoDiferencia;

  constructor(
    private caja: CajaService,
    private auth: AuthProfileService,
    private errores: ErrorMessagesService,
    private dialogRef: MatDialogRef<CortesAnterioresDialogComponent>
  ) {}

  ngOnInit(): void {
    void this.auth.puedeAutorizarCaja().then((si) => (this.autoriza = si));
    this.caja
      .getCortes()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (cortes) => {
          this.cortes = cortes;
          this.cargando = false;
        },
        error: (e) => {
          this.error = this.errores.getUserMessage(e, 'cargar los cortes');
          this.cargando = false;
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  resumen(c: CajaCorte): string {
    const total = c.totalCobrado != null ? `Cobrado ${formatMoneyMx(c.totalCobrado, 2)}` : 'Solo efectivo';
    return c.createdByNombre ? `${total} · ${c.createdByNombre}` : total;
  }

  cuadra(c: CajaCorte): boolean {
    return Math.abs(Number(c.diferencia) || 0) < 0.01;
  }

  alternar(c: CajaCorte): void {
    this.abiertoId = this.abiertoId === c.id ? '' : c.id || '';
    this.secciones = this.abiertoId ? seccionesCorte(c) : [];
  }

  verMas(): void {
    this.visibles += CORTES_POR_PAGINA;
  }

  imprimir(c: CajaCorte): void {
    imprimirDocumentoHtml(documentoCorte80(c));
  }

  puedeAnular(c: CajaCorte): boolean {
    return this.autoriza && puedeAnularCorte(c, this.cortes, this.caja.hoyLocalIsoDate());
  }

  async anular(c: CajaCorte): Promise<void> {
    const conf = await Swal.fire({
      icon: 'question',
      title: '¿Anular este corte?',
      text: 'Los cobros no se borran: vuelven a quedar pendientes para que hagas el corte otra vez.',
      showCancelButton: true,
      confirmButtonText: 'Anular corte',
      cancelButtonText: 'Dejarlo',
    });
    if (!conf.isConfirmed) return;
    this.anulando = true;
    try {
      await this.caja.anularCorte(c);
      this.abiertoId = '';
    } catch (e) {
      mostrarFalla(e, 'anular el corte', { titulo: 'No se anuló' });
    } finally {
      this.anulando = false;
    }
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
