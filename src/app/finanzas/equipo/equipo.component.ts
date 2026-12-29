import { Component, OnDestroy, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import Swal from '../../core/ui/katzen-swal';
import { mostrarFalla } from '../../core/ui/mensajes';
import { textoCoincide } from '../../core/utils/text-search.util';
import { EquipoDialogComponent } from './equipo-dialog.component';
import { EquipoService } from './equipo.service';
import {
  ESTADO_EQUIPO_LABELS,
  EquipoClinica,
  ResumenEquipo,
  TIPOS_EQUIPO,
  TIPO_EQUIPO_LABELS,
  TipoEquipo,
  resumenEquipo,
  totalEquipo,
} from './equipo.util';

/** Spec 159 — Finanzas > Mobiliario y equipo: lo invertido en el local, aparte de inventario, ventas y gastos. */
@Component({
  selector: 'app-equipo',
  templateUrl: './equipo.component.html',
  styleUrls: ['./equipo.component.scss'],
})
export class EquipoComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  readonly columnas = ['nombre', 'estado', 'piezas', 'costo', 'total', 'fecha', 'acciones'];
  readonly tipos = TIPOS_EQUIPO;
  readonly tipoLabels = TIPO_EQUIPO_LABELS;
  readonly estadoLabels = ESTADO_EQUIPO_LABELS;
  readonly total = totalEquipo;

  equipo: EquipoClinica[] = [];
  filas: EquipoClinica[] = [];
  resumen: ResumenEquipo = resumenEquipo([]);
  bajas = 0;
  loading = true;
  busqueda = '';
  tipo: TipoEquipo | '' = '';
  verBajas = false;

  constructor(
    private equipos: EquipoService,
    private dialog: MatDialog
  ) {}

  ngOnInit(): void {
    this.equipos
      .getEquipo()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (lista) => {
          this.equipo = lista;
          this.resumen = resumenEquipo(lista);
          this.bajas = lista.filter((e) => !e.activo).length;
          if (!this.bajas) this.verBajas = false;
          this.filtrar();
          this.loading = false;
        },
        error: (error) => {
          this.loading = false;
          mostrarFalla(error, 'cargar el equipo');
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  filtrar(): void {
    this.filas = this.equipo.filter(
      (e) =>
        e.activo !== this.verBajas &&
        (!this.tipo || e.tipo === this.tipo) &&
        (!this.busqueda.trim() ||
          textoCoincide(`${e.nombre} ${this.tipoLabels[e.tipo]} ${e.notas || ''}`, this.busqueda.trim()))
    );
  }

  abrir(equipo?: EquipoClinica): void {
    this.dialog
      .open(EquipoDialogComponent, { ...ADMIN_DIALOG_FORM, data: { equipo } })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) Swal.fire({ icon: 'success', title: 'Guardado', timer: 1200, showConfirmButton: false });
      });
  }

  async darDeBaja(e: EquipoClinica): Promise<void> {
    const r = await Swal.fire({
      title: `¿Dar de baja «${e.nombre}»?`,
      text: 'Deja de sumar en lo invertido. No se borra: queda en «Dados de baja» y lo puedes regresar.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, dar de baja',
      cancelButtonText: 'Cancelar',
    });
    if (r.isConfirmed) await this.cambiarActivo(e, false, 'dar de baja el equipo');
  }

  async regresar(e: EquipoClinica): Promise<void> {
    await this.cambiarActivo(e, true, 'regresar el equipo');
  }

  private async cambiarActivo(e: EquipoClinica, activo: boolean, accion: string): Promise<void> {
    if (!e.id) return;
    try {
      await this.equipos.cambiarActivo(e.id, activo);
    } catch (error) {
      mostrarFalla(error, accion);
    }
  }
}
