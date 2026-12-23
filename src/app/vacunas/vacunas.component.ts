import { Component, OnDestroy, OnInit, ViewChild, AfterViewInit } from '@angular/core';
import { avisoBreve } from '../core/ui/aviso-breve';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { VacunasService } from './vacunas.service';
import { PacientesService } from '../pacientes/pacientes.service';
import { MatDialog } from '@angular/material/dialog';
import { VacunaDialogComponent } from './vacuna-dialog.component';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import Swal from 'sweetalert2/dist/sweetalert2.js';
import { VacunaDetalleComponent } from './vacuna-detalle.component';
import { ErrorMessagesService } from '../core/error-messages.service';
import { LoggerService } from '../core/logger.service';
import { LoadingService, LOADING_MESSAGES } from '../core/loading.service';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_DETAIL, ADMIN_DIALOG_FORM } from '../core/config/admin-ui.config';
import { SalidaDialogComponent } from '../inventario/movimientos/salida-dialog.component';
import { VisitasService } from '../visitas/visitas.service';
import { VisitaDialogComponent } from '../visitas/visita-dialog.component';
import { promptMontoVisita } from '../visitas/visita-atalho.util';
import { fechaParaFormulario } from '../core/utils/fecha-formulario.util';
import { bloquearCobroDirectoEnCaja } from '../core/utils/cobro-integridad.util';
import { contarRefuerzosClinicos } from './esquema-vacuna.util';
import {
  coincidenciaTextoListado,
  fechaHoyListadoLocal,
  filtrarListadoAgendaOBusqueda,
  listadoFechaIso,
  metaListadoHoyManana,
  partirListadoHoyManana,
} from '../core/utils/listado-hoy-manana.util';

@Component({
  selector: 'app-vacunas',
  templateUrl: './vacunas.component.html',
  styleUrls: ['./vacunas.component.css'],
})
export class VacunasComponent implements OnInit, OnDestroy, AfterViewInit {
  private readonly destroy$ = new Subject<void>();
  displayedColumns: string[] = [
    'fecha_vacuna',
    'paciente',
    'tipo_vacuna',
    'estado',
    'proxima_dosis',
    'veterinario',
    'acciones',
  ];
  menuContext: any = null;
  dataSource = new MatTableDataSource<any>([]);
  dataSourceHoy = new MatTableDataSource<any>([]);
  dataSourceManana = new MatTableDataSource<any>([]);
  private todasFilas: any[] = [];
  /** Registros tal como están guardados (spec 127: la edición parte de aquí, no de la fila). */
  private vacunasCrudas: any[] = [];
  buscarTexto = '';
  tablaInicializada = false;
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  readonly pageSize = 50;
  pacientesMap: { [id: string]: string } = {};
  pacientesClienteMap: { [id: string]: string } = {};
  loading = false;

  get modoBusqueda(): boolean {
    return !!this.buscarTexto.trim();
  }

  get listadoMeta(): string {
    if (this.loading || !this.todasFilas.length) return '';
    return metaListadoHoyManana({
      visibles: this.dataSource?.data?.length || 0,
      visiblesHoy: this.dataSourceHoy?.data?.length || 0,
      visiblesManana: this.dataSourceManana?.data?.length || 0,
      totales: this.estadisticas.total || this.todasFilas.length,
      query: this.buscarTexto,
    });
  }

  get todasFilasTieneDatos(): boolean {
    return this.todasFilas.length > 0;
  }

  get seccionHoyVacia(): boolean {
    return !this.loading && !this.modoBusqueda && this.todasFilas.length > 0 && !this.dataSourceHoy.data.length;
  }

  get seccionMananaVacia(): boolean {
    return !this.loading && !this.modoBusqueda && this.todasFilas.length > 0 && !this.dataSourceManana.data.length;
  }

  get busquedaSinResultados(): boolean {
    return !this.loading && this.todasFilas.length > 0 && !this.dataSource.data.length && this.modoBusqueda;
  }
  estadisticas = {
    total: 0,
    pendientes: 0,
    aplicadas: 0,
    delMes: 0,
    estaSemana: 0,
    vencidas: 0,
  };

  constructor(
    private vacunasService: VacunasService,
    private pacientesService: PacientesService,
    private dialog: MatDialog,
    private errorMessages: ErrorMessagesService,
    private logger: LoggerService,
    private loadingService: LoadingService,
    private visitasService: VisitasService
  ) {}

  /** Spec 132 — si su ticket se borró, el menú deja volver a mandarlo a cobrar. */
  abrirMenu(fila: any): void {
    this.menuContext = fila;
    void this.visitasService.olvidarTicketBorrado(fila);
  }

  ngOnInit(): void {
    this.pacientesService
      .getPacientes()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (pacientes) => {
          (pacientes || []).forEach((p: { id: string; nombre?: string; cliente_id?: string; idCliente?: string }) => {
            this.pacientesMap[p.id] = p.nombre ? p.nombre : 'N/P';
            this.pacientesClienteMap[p.id] = p.cliente_id || p.idCliente || '';
          });
          this.cargarVacunas();
        },
        error: (error) => {
          this.logger.error('Error al cargar pacientes para vacunas:', error);
          Swal.fire({
            icon: 'error',
            title: 'Error',
            text: this.errorMessages.getUserMessage(error, 'cargar datos'),
            showCancelButton: true,
            confirmButtonText: 'Reintentar',
            cancelButtonText: 'Cerrar',
          }).then((result) => {
            if (result.isConfirmed) {
              this.ngOnInit();
            }
          });
        },
      });
  }

  ngAfterViewInit(): void {
    if (this.paginator) this.dataSource.paginator = this.paginator;
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  cargarVacunas() {
    this.loading = true;
    this.vacunasService
      .getVacunas()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (vacunas) => {
          const vacunasActivas = (vacunas || []).filter((v: { activo?: boolean }) => v.activo !== false);
          this.vacunasCrudas = vacunasActivas;
          this.todasFilas = vacunasActivas.map((vacuna: any) => {
            const pacienteId = vacuna.paciente_id || vacuna.idPaciente;
            const fechaVacuna =
              vacuna.fecha_vacuna || vacuna.fechaAplicacion || vacuna.fecha_aplicacion || vacuna.fechaRegistro;
            const proximaDosis = vacuna.proxima_dosis || vacuna.proximaAplicacion || vacuna.proxima_aplicacion;
            const tipoVacuna = vacuna.tipo_vacuna || vacuna.vacuna;
            const veterinario = vacuna.veterinario || vacuna.veterinario_nombre || 'N/A';
            let estado = 'pendiente';
            if (vacuna.estado) {
              estado = vacuna.estado;
            } else if (vacuna.aplicada === true) {
              estado = 'aplicada';
            } else if (vacuna.aplicada === false) {
              estado = 'pendiente';
            }
            return {
              ...vacuna,
              paciente_id: pacienteId,
              paciente: this.pacientesMap[pacienteId] || 'N/P',
              fecha_vacuna_iso: listadoFechaIso(fechaVacuna),
              proxima_dosis_iso: listadoFechaIso(proximaDosis),
              fecha_vacuna: this.formatearFecha(fechaVacuna),
              proxima_dosis: this.formatearFecha(proximaDosis),
              tipo_vacuna: tipoVacuna,
              veterinario: veterinario,
              estado: estado,
            };
          });
          this.calcularEstadisticas(vacunasActivas);
          this.aplicarVistaListado();
          this.tablaInicializada = true;
          this.loading = false;
        },
        error: (error) => {
          this.logger.error('Error al cargar vacunas:', error);
          this.loading = false;
          Swal.fire({
            icon: 'error',
            title: 'Error al Cargar Vacunas',
            html: `
            <p>No se pudieron cargar las vacunas del sistema.</p>
            <p class="text-muted">Por favor, verifica tu conexión e intenta de nuevo.</p>
          `,
            confirmButtonText: 'Reintentar',
            showCancelButton: true,
            cancelButtonText: 'Cerrar',
          }).then((result) => {
            if (result.isConfirmed) {
              this.cargarVacunas();
            }
          });
        },
      });
  }

  calcularEstadisticas(vacunas: any[]) {
    this.estadisticas.total = vacunas.length;
    this.estadisticas.pendientes = vacunas.filter((v) => v.estado === 'pendiente' || !v.aplicada).length;
    this.estadisticas.aplicadas = vacunas.filter((v) => v.estado === 'aplicada' || v.aplicada).length;
    const mes = new Date().toISOString().slice(0, 7);
    this.estadisticas.delMes = vacunas.filter((v) => {
      const f = String(v.fecha_vacuna || v.fecha_aplicacion || v.created_at || '');
      return f.slice(0, 7) === mes;
    }).length;
    const refuerzos = contarRefuerzosClinicos(vacunas);
    this.estadisticas.estaSemana = refuerzos.estaSemana;
    this.estadisticas.vencidas = refuerzos.vencidas;
  }

  formatearFecha(fecha: any): string {
    if (!fecha) return 'N/P';

    try {
      if (fecha instanceof Date) {
        return fecha.toLocaleDateString('es-ES', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        });
      }

      if (typeof fecha === 'string') {
        const date = fechaParaFormulario(fecha);
        if (date) {
          return date.toLocaleDateString('es-ES', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          });
        }
      }

      return 'N/P';
    } catch (error) {
      return 'N/P';
    }
  }

  aplicarFiltro(event: Event) {
    this.buscarTexto = (event.target as HTMLInputElement).value || '';
    this.aplicarVistaListado();
  }

  private vacunaFechasIso = (v: { fecha_vacuna_iso?: string; proxima_dosis_iso?: string }) => [
    v.fecha_vacuna_iso,
    v.proxima_dosis_iso,
  ];

  private aplicarVistaListado(): void {
    const hoyIso = fechaHoyListadoLocal();
    const coincide = (v: Record<string, unknown>, q: string) =>
      coincidenciaTextoListado(
        [
          v['paciente'],
          v['tipo_vacuna'],
          v['estado'],
          v['veterinario'],
          v['fecha_vacuna'],
          v['proxima_dosis'],
          v['fecha_vacuna_iso'],
          v['proxima_dosis_iso'],
        ],
        q
      );
    if (this.modoBusqueda) {
      this.dataSource.data = filtrarListadoAgendaOBusqueda(this.todasFilas, {
        query: this.buscarTexto,
        hoyIso,
        getFechasIso: this.vacunaFechasIso,
        coincideBusqueda: coincide,
      });
      this.dataSourceHoy.data = [];
      this.dataSourceManana.data = [];
      setTimeout(() => {
        if (this.paginator) {
          this.dataSource.paginator = this.paginator;
          this.paginator.firstPage();
        }
      });
      return;
    }
    const partes = partirListadoHoyManana(this.todasFilas, this.vacunaFechasIso, { hoyIso });
    this.dataSourceHoy.data = [...partes.hoy];
    this.dataSourceManana.data = [...partes.manana];
    this.dataSource.data = [...partes.hoy, ...partes.manana];
  }

  abrirModalVacuna(vacuna: any = null) {
    // Si es una vacuna existente (edición), abrir directamente
    if (vacuna && vacuna.id) {
      const dialogRef = this.dialog.open(VacunaDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        // Spec 127: la fila trae textos de la tabla («N/A», «N/P»); se edita el registro original.
        data: { ...(this.vacunasCrudas.find((v) => v.id === vacuna.id) || vacuna) },
      });

      dialogRef
        .afterClosed()
        .pipe(takeUntil(this.destroy$))
        .subscribe((result) => {
          if (result) {
            this.loadingService.hide();
            this.cargarVacunas();
          }
        });
    } else {
      const dialogRef = this.dialog.open(VacunaDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        data: {},
      });

      dialogRef
        .afterClosed()
        .pipe(takeUntil(this.destroy$))
        .subscribe((result) => {
          if (result) {
            this.loadingService.hide();
            this.cargarVacunas();
          }
        });
    }
  }

  editarVacuna(vacuna: any) {
    this.abrirModalVacuna(vacuna);
  }

  verVacuna(vacuna: any) {
    const dialogRef = this.dialog.open(VacunaDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      data: { ...vacuna, modoSoloLectura: true },
    });
  }

  verVacunaDetalle(vacuna: any) {
    const dialogRef = this.dialog.open(VacunaDetalleComponent, {
      ...ADMIN_DIALOG_DETAIL,
      data: vacuna,
    });
  }

  async eliminarVacuna(vacuna: any) {
    const nombreVacuna = this.getNombreVacuna(vacuna.tipo_vacuna || vacuna.vacuna);
    const nombrePaciente = vacuna.paciente || 'N/P';

    const result = await Swal.fire({
      icon: 'warning',
      title: '¿Borrar esta vacuna?',
      html: `
        <p>Estás a punto de <strong>borrar</strong> la siguiente vacuna:</p>
        <div style="background: #f8f9fa; padding: 10px; border-radius: 5px; margin: 10px 0;">
          <p><strong>Vacuna:</strong> ${nombreVacuna}</p>
          <p><strong>Paciente:</strong> ${nombrePaciente}</p>
          ${vacuna.fecha_vacuna ? `<p><strong>Fecha:</strong> ${vacuna.fecha_vacuna}</p>` : ''}
        </div>
        <p class="text-muted">Se ocultará del listado. Los datos se conservan.</p>
      `,
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Sí, borrar',
      cancelButtonText: 'Cancelar',
    });

    if (result.isConfirmed) {
      this.loadingService.show();
      try {
        await this.vacunasService.bajaLogicaVacuna(vacuna.id);
        this.loadingService.hide();
        setTimeout(() => {
          void avisoBreve('Vacuna borrada');
          this.cargarVacunas();
        }, 0);
      } catch (error) {
        this.loadingService.hide();
        setTimeout(
          () =>
            Swal.fire({
              icon: 'error',
              title: 'Error al borrar',
              text: this.errorMessages.getUserMessage(error, 'eliminar vacuna'),
            }),
          0
        );
      }
    }
  }

  async cambiarEstado(vacuna: any, nuevoEstado: string) {
    this.loadingService.show();
    try {
      if (nuevoEstado === 'aplicada') {
        await this.vacunasService.marcarAplicada(vacuna.id);
      } else {
        await this.vacunasService.marcarPendiente(vacuna.id);
      }
      this.loadingService.hide();
      setTimeout(() => {
        void avisoBreve('¡Estado actualizado!', `Vacuna marcada como ${nuevoEstado}`);
        this.cargarVacunas();
      }, 0);
    } catch (error) {
      this.loadingService.hide();
      setTimeout(
        () =>
          Swal.fire({
            icon: 'error',
            title: 'Error',
            text: this.errorMessages.getUserMessage(error, 'cambiar estado vacuna'),
          }),
        0
      );
    }
  }

  getEstadoColor(estado: string | boolean): string {
    // Normalizar a string
    const estadoStr =
      typeof estado === 'boolean' ? (estado ? 'aplicada' : 'pendiente') : (estado || 'pendiente').toLowerCase();

    switch (estadoStr) {
      case 'aplicada':
      case 'completada':
        return '#4caf50'; // Verde
      case 'pendiente':
        return '#ff9800'; // Naranja
      case 'cancelada':
        return '#f44336'; // Rojo
      case 'en_proceso':
        return '#2196f3'; // Azul
      default:
        return '#9e9e9e'; // Gris
    }
  }

  getEstadoText(estado: string | boolean): string {
    // Normalizar a string
    const estadoStr =
      typeof estado === 'boolean' ? (estado ? 'aplicada' : 'pendiente') : (estado || 'pendiente').toLowerCase();

    switch (estadoStr) {
      case 'aplicada':
      case 'completada':
        return 'Aplicada';
      case 'pendiente':
        return 'Pendiente';
      case 'cancelada':
        return 'Cancelada';
      case 'en_proceso':
        return 'En Proceso';
      default:
        return 'Desconocido';
    }
  }

  getVacunaIcono(tipo: string): string {
    switch (tipo) {
      case 'quintuple':
        return 'vaccines';
      case 'sextuple':
        return 'vaccines';
      case 'antirrabica':
        return 'security';
      case 'coronavirus':
        return 'coronavirus';
      case 'triple_felina':
        return 'pets';
      case 'leucemia':
        return 'healing';
      case 'parvovirus':
        return 'bug_report';
      case 'moquillo':
        return 'sick';
      case 'hepatitis':
        return 'medical_services';
      default:
        return 'vaccines';
    }
  }

  // Mapa de tipos de vacunas para conversión rápida
  private tiposVacunasMap: { [key: string]: string } = {
    puppy: 'Puppy',
    quintuple: 'Quíntuple',
    sextuple: 'Séxtuple',
    triple_felina: 'Triple Felina',
    antirrabica: 'Antirrábica',
    bordetella: 'Bordetella',
    leucemia_felina: 'Leucemia Felina',
    giardia: 'Giardia',
    mixomatosis: 'Mixomatosis',
    rhdv_rhdv2: 'RHDV / RHDV2',
    otra_conejo: 'Otra (conejo)',
    coronavirus: 'Coronavirus',
    parvovirus: 'Parvovirus',
    moquillo: 'Moquillo',
    hepatitis: 'Hepatitis',
    leucemia: 'Leucemia',
    otra: 'Otra',
  };

  // Convertir valor técnico a nombre formateado
  getNombreVacuna(value: string): string {
    if (!value) return 'N/A';

    // Intentar obtener del mapa
    if (this.tiposVacunasMap[value]) {
      return this.tiposVacunasMap[value];
    }

    // Si no está en el mapa, formatear el valor
    // Reemplazar guiones bajos por espacios y capitalizar cada palabra
    return value
      .replace(/_/g, ' ')
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  getVacunaColor(tipo: string): string {
    switch (tipo) {
      case 'quintuple':
        return '#4caf50';
      case 'sextuple':
        return '#2196f3';
      case 'antirrabica':
        return '#ff9800';
      case 'coronavirus':
        return '#f44336';
      case 'triple_felina':
        return '#9c27b0';
      case 'leucemia':
      case 'leucemia_felina':
        return '#00bcd4';
      case 'parvovirus':
        return '#795548';
      case 'moquillo':
        return '#607d8b';
      case 'hepatitis':
        return '#e91e63';
      case 'puppy':
        return '#673ab7';
      case 'bordetella':
        return '#009688';
      case 'giardia':
        return '#ff5722';
      default:
        return '#666';
    }
  }

  getDiasRestantesColor(dias: number): string {
    if (dias < 0) return '#f44336'; // Vencida
    if (dias <= 7) return '#ff9800'; // Próxima
    if (dias <= 30) return '#2196f3'; // En un mes
    return '#4caf50'; // Lejana
  }

  getDiasRestantesText(dias: number): string {
    if (dias < 0) return `Vencida hace ${Math.abs(dias)} días`;
    if (dias === 0) return 'Hoy';
    if (dias === 1) return 'Mañana';
    if (dias < 7) return `En ${dias} días`;
    if (dias < 30) {
      const semanas = Math.ceil(dias / 7);
      return `En ${semanas} semana${semanas > 1 ? 's' : ''}`;
    }
    const meses = Math.ceil(dias / 30);
    return `En ${meses} mes${meses > 1 ? 'es' : ''}`;
  }

  /** Spec 040 — vacuna aplicada → ticket de visita. */
  async agregarAVisita(vacuna: any): Promise<void> {
    if (!vacuna?.id) return;
    if (vacuna.visitaId) {
      Swal.fire({
        icon: 'info',
        title: 'Ya en cuenta del día',
        text: `Vinculada al ticket ${vacuna.visitaId}.`,
      });
      return;
    }
    const est = String(vacuna.estado || '').toLowerCase();
    const aplicada = est === 'aplicada' || est === 'completada' || vacuna.aplicada === true;
    if (!aplicada) {
      Swal.fire('Vacuna pendiente', 'Solo vacunas aplicadas se agregan al ticket.', 'warning');
      return;
    }
    const pacienteId = vacuna.paciente_id || vacuna.idPaciente;
    const clienteId = vacuna.cliente_id || vacuna.idCliente || this.pacientesClienteMap[pacienteId] || '';
    if (!clienteId) {
      Swal.fire('Falta cliente', 'No se pudo resolver el dueño de la mascota.', 'warning');
      return;
    }
    const tipo = vacuna.tipo_vacuna || vacuna.vacuna || 'vacuna';
    const monto = await promptMontoVisita(
      'Monto de la vacuna',
      `¿Cuánto se cobrará por ${this.getNombreVacuna(tipo)}?`,
      Number(vacuna.precio) || 0
    );
    if (monto == null || !(monto > 0)) return;
    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      const { visitaId } = await this.visitasService.agregarServicioAVisita({
        cliente_id: clienteId,
        paciente_id: pacienteId,
        paciente: vacuna.paciente || this.pacientesMap[pacienteId],
        descripcion: `Vacuna · ${this.getNombreVacuna(tipo)} · ${vacuna.paciente || this.pacientesMap[pacienteId] || 'paciente'}`,
        monto,
        categoria: 'vacuna',
        vacunaId: vacuna.id,
        fecha: String(vacuna.fecha_vacuna || vacuna.fechaAplicacion || '').slice(0, 10) || undefined,
      });
      const visita = await this.visitasService.getVisita(visitaId);
      this.dialog.open(VisitaDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        data: { visita: visita || undefined, cliente_id: clienteId },
      });
      Swal.fire({ icon: 'success', title: 'Agregada a visita', timer: 1400, showConfirmButton: false });
      this.cargarVacunas();
    } catch (error) {
      this.logger.error('Error vacuna→visita:', error);
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'agregar a visita'), 'error');
    } finally {
      this.loadingService.hide();
    }
  }

  /** Spec 022 — descontar dosis/producto de inventario (sin duplicar catálogo). */
  consumirInventario(vacuna: any): void {
    if (!vacuna) return;
    const pacienteId = vacuna.idPaciente || vacuna.paciente_id;
    const pacienteNombre = vacuna.paciente || this.pacientesMap[pacienteId] || 'paciente';
    this.dialog.open(SalidaDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      width: '720px',
      disableClose: true,
      data: {
        pacienteId,
        pacienteNombre,
        motivoDefault: 'uso_consulta',
        hideRegistrarEnCaja: true,
        observaciones: `Vacuna · ${vacuna.tipo_vacuna || vacuna.vacuna || ''} · dosis ${vacuna.dosis || ''}`.trim(),
        titulo: 'Consumir inventario (vacuna)',
        subtitulo: `Descuenta el producto/dosis aplicado a ${pacienteNombre}`,
      },
    });
  }
}
