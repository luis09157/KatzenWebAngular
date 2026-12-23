import { Component, OnDestroy, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ADMIN_DIALOG_CONFIG } from '../core/config/admin-ui.config';
import { CajaCorteDialogComponent } from './caja-corte-dialog.component';
import { CajaService } from './caja.service';
import { CajaMovimiento } from './caja.models';
import { debeMostrarBannerCorte, turnoEstaAbierto, yaHayCorteDelDia } from './caja-turno.util';
import { movimientosPendientesDeCorte } from './caja-corte.util';

@Component({
  selector: 'app-caja-corte-banner',
  templateUrl: './caja-corte-banner.component.html',
  styleUrls: ['./caja-corte-banner.component.scss'],
})
export class CajaCorteBannerComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  visible = false;
  /** Ya hubo corte hoy pero entraron cobros después → corte complementario. */
  complementario = false;
  private movimientos: CajaMovimiento[] = [];
  private fecha = '';

  constructor(
    private caja: CajaService,
    private dialog: MatDialog
  ) {}

  ngOnInit(): void {
    this.fecha = this.caja.hoyLocalIsoDate();
    combineLatest([
      this.caja.getTurno(this.fecha),
      this.caja.getCortes(),
      this.caja.getMovimientos(),
      this.caja.getEfectivoDelDia(this.fecha),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ([turno, cortes, movs, efectivo]) => {
          this.movimientos = movs || [];
          const hayCorteHoy = yaHayCorteDelDia(cortes, this.fecha);
          const huboVentasHoy = (movs || []).some(
            (m) => m.activo !== false && m.tipo === 'ingreso' && String(m.fecha || '') === this.fecha
          );
          const pendientesTrasCorte = hayCorteHoy
            ? movimientosPendientesDeCorte(movs || [], cortes || [], this.fecha).length +
              movimientosPendientesDeCorte(efectivo, cortes || [], this.fecha).length
            : 0;
          this.complementario = hayCorteHoy && pendientesTrasCorte > 0;
          this.visible =
            this.complementario ||
            debeMostrarBannerCorte({
              turnoAbierto: turnoEstaAbierto(turno),
              hayCorteHoy,
              huboVentasHoy,
              horaLocal: new Date().getHours(),
            });
        },
        error: () => {
          this.visible = false;
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  abrirCorte(): void {
    this.dialog.open(CajaCorteDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      width: '520px',
      data: { fecha: this.fecha || this.caja.hoyLocalIsoDate(), movimientos: this.movimientos },
    });
  }
}
