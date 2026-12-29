import { VisitasService } from '../visitas/visitas.service';
import { ticketAlBorrar } from '../visitas/borrar-servicio';
import { mostrarFalla } from '../core/ui/mensajes';
import { Component, OnInit, OnDestroy, Input, Output, EventEmitter, OnChanges, Injector, inject } from '@angular/core';
import { avisoBreve } from '../core/ui/aviso-breve';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';
import { BaniosPacienteService, BanioPaciente } from './banios-paciente.service';
import { BaniosService } from '../banios/banios.service';
import { BanioDialogComponent } from '../banios/banio-dialog.component';
import { BanioDetalleComponent } from '../banios/banio-detalle.component';
import { LoggerService } from '../core/logger.service';
import { ADMIN_DIALOG_DETAIL, ADMIN_DIALOG_FORM } from '../core/config/admin-ui.config';
import Swal from '../core/ui/katzen-swal';

@Component({
  selector: 'app-banios-paciente',
  templateUrl: './banios-paciente.component.html',
  styleUrls: ['./banios-paciente.component.scss'],
})
export class BaniosPacienteComponent implements OnInit, OnDestroy, OnChanges {
  private readonly destroy$ = new Subject<void>();
  @Input() pacienteId: string = '';
  @Input() pacienteNombre: string = '';
  @Input() clienteId: string = '';
  @Input() clienteNombre: string = '';
  @Output() banioCreado = new EventEmitter<any>();
  @Output() banioActualizado = new EventEmitter<any>();
  @Output() banioEliminado = new EventEmitter<any>();

  banios: BanioPaciente[] = [];
  baniosFiltrados: BanioPaciente[] = [];
  searchTerm: string = '';
  isLoading = false;

  // Estadísticas
  estadisticas = {
    total: 0,
    programados: 0,
    en_proceso: 0,
    completados: 0,
    cancelados: 0,
    ingresos_totales: 0,
  };

  private readonly injector = inject(Injector);

  constructor(
    private baniosPacienteService: BaniosPacienteService,
    private baniosService: BaniosService,
    private dialog: MatDialog,
    private logger: LoggerService
  ) {}

  ngOnInit() {
    if (this.pacienteId) {
      this.cargarBanios();
      this.cargarEstadisticas();
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  ngOnChanges() {
    if (this.pacienteId) {
      this.cargarBanios();
      this.cargarEstadisticas();
    }
  }

  cargarBanios() {
    if (!this.pacienteId) return;

    this.isLoading = true;
    this.baniosPacienteService
      .getBaniosPorPaciente(this.pacienteId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (banios) => {
          // Ordenar baños por fecha (más recientes primero)
          this.banios = this.ordenarBaniosPorFecha(banios);
          this.baniosFiltrados = this.banios;
          this.isLoading = false;
        },
        error: (error) => {
          this.logger.error('Error al cargar baños:', error);
          this.isLoading = false;
          mostrarFalla(error, 'No se pudieron cargar los baños del paciente');
        },
      });
  }

  /**
   * Ordena los baños por fecha, más recientes primero
   */
  private ordenarBaniosPorFecha(banios: BanioPaciente[]): BanioPaciente[] {
    return [...banios].sort((a, b) => {
      // Intentar parsear fechas
      const fechaA = this.parsearFechaBanio(a.fecha_banio, a.hora_banio);
      const fechaB = this.parsearFechaBanio(b.fecha_banio, b.hora_banio);

      // Ordenar descendente (más recientes primero)
      return fechaB.getTime() - fechaA.getTime();
    });
  }

  /**
   * Parsea la fecha del baño para ordenamiento
   */
  private parsearFechaBanio(fecha: string, hora: string): Date {
    try {
      // Si viene en formato YYYY-MM-DD
      if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        const horaCompleta = hora || '00:00';
        return new Date(`${fecha}T${horaCompleta}`);
      }
      // Si viene en formato ISO
      if (fecha && fecha.includes('T')) {
        return new Date(fecha);
      }
      // Fallback: fecha actual
      return new Date();
    } catch {
      return new Date();
    }
  }

  cargarEstadisticas() {
    if (!this.pacienteId) return;

    this.logger.log('Cargando estadísticas para paciente:', this.pacienteId);

    this.baniosPacienteService
      .getEstadisticasBaniosPaciente(this.pacienteId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (stats) => {
          this.logger.log('Estadísticas cargadas:', stats);
          this.estadisticas = stats;
        },
        error: (error) => {
          this.logger.error('Error al cargar estadísticas:', error);
        },
      });
  }

  onSearchInput(event: any) {
    this.searchTerm = event.target.value;
    this.filtrarBanios();
  }

  filtrarBanios() {
    if (!this.searchTerm.trim()) {
      this.baniosFiltrados = this.banios;
      return;
    }

    this.baniosPacienteService
      .buscarBaniosPaciente(this.pacienteId, this.searchTerm)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (banios) => {
          // Mantener el ordenamiento al filtrar
          this.baniosFiltrados = this.ordenarBaniosPorFecha(banios);
        },
        error: (error) => {
          this.logger.error('Error al buscar baños:', error);
        },
      });
  }

  agregarBanio() {
    const dialogRef = this.dialog.open(BanioDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      panelClass: ['admin-dialog-panel', 'banio-dialog-container'],
      data: {
        paciente_id: this.pacienteId,
        paciente: this.pacienteNombre,
        cliente_id: this.clienteId,
        cliente: this.clienteNombre,
        paciente_nombre: this.pacienteNombre,
        cliente_nombre: this.clienteNombre,
        isEditMode: false,
        hidePatientInfo: true,
      },
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result) {
          this.cargarBanios();
          this.cargarEstadisticas();
          this.banioCreado.emit(result);
        }
      });
  }

  editarBanio(banio: BanioPaciente) {
    const dialogRef = this.dialog.open(BanioDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      panelClass: ['admin-dialog-panel', 'banio-dialog-container'],
      data: {
        ...banio,
        paciente: this.pacienteNombre,
        cliente: this.clienteNombre,
        paciente_id: banio.paciente_id || this.pacienteId,
        cliente_id: (banio as any).cliente_id || this.clienteId,
        paciente_nombre: this.pacienteNombre,
        cliente_nombre: this.clienteNombre,
        isEditMode: true,
        hidePatientInfo: true,
      },
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result) {
          this.cargarBanios();
          this.cargarEstadisticas();
          this.banioActualizado.emit(result);
        }
      });
  }

  verDetalleBanio(banio: BanioPaciente) {
    const dialogRef = this.dialog.open(BanioDetalleComponent, {
      ...ADMIN_DIALOG_DETAIL,
      data: banio,
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {});
  }

  async eliminarBanio(banio: BanioPaciente): Promise<void> {
    const ticket = await ticketAlBorrar(this.injector.get(VisitasService), `Katzen/Banios/${banio.id}`);
    if (!ticket) return;
    Swal.fire({
      title: '¿Borrar este baño?',
      text: `El baño del ${banio.fecha_formateada} se ocultará del listado. Los datos se conservan.${ticket.aviso}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Sí, borrar',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.isConfirmed) {
        ticket
          .quitar()
          .then(() => this.baniosPacienteService.bajaLogicaBanioPaciente(banio.id!))
          .then(() => {
            void avisoBreve('Borrado', 'El baño ha sido borrado correctamente');
            this.cargarBanios();
            this.cargarEstadisticas();
            this.banioEliminado.emit(banio);
          })
          .catch((error) => {
            this.logger.error('Error al eliminar baño:', error);
            mostrarFalla(error, 'No se pudo borrar el baño');
          });
      }
    });
  }

  cambiarEstadoBanio(banio: BanioPaciente, nuevoEstado: string) {
    this.baniosPacienteService
      .cambiarEstadoBanioPaciente(banio.id!, nuevoEstado as any)
      .then(() => {
        void avisoBreve('Estado actualizado', `El baño ha sido marcado como ${nuevoEstado}`);
        this.cargarBanios();
        this.cargarEstadisticas();
      })
      .catch((error) => {
        this.logger.error('Error al cambiar estado:', error);
        mostrarFalla(error, 'No se pudo cambiar el estado del baño');
      });
  }

  marcarComoPagado(banio: BanioPaciente) {
    this.baniosPacienteService
      .marcarComoPagado(banio.id!)
      .then(() => {
        void avisoBreve('Pago registrado', 'El baño ha sido marcado como pagado');
        this.cargarBanios();
        this.cargarEstadisticas();
      })
      .catch((error) => {
        this.logger.error('Error al marcar como pagado:', error);
        mostrarFalla(error, 'No se pudo marcar como pagado');
      });
  }

  getEstadoColor(estado: string): string {
    switch (estado) {
      case 'programado':
        return '#2196F3';
      case 'en_proceso':
        return '#FF9800';
      case 'completado':
        return '#4CAF50';
      case 'cancelado':
        return '#F44336';
      default:
        return '#757575';
    }
  }

  getEstadoIcon(estado: string): string {
    switch (estado) {
      case 'programado':
        return 'schedule';
      case 'en_proceso':
        return 'play_circle';
      case 'completado':
        return 'check_circle';
      case 'cancelado':
        return 'cancel';
      default:
        return 'help';
    }
  }

  getTipoServicioIcon(tipo: string): string {
    switch (tipo?.toLowerCase()) {
      case 'baño básico':
        return 'shower';
      case 'corte pelo':
        return 'content_cut';
      case 'baño completo':
        return 'bathtub';
      case 'corte y baño':
        return 'spa';
      default:
        return 'pets';
    }
  }
}
