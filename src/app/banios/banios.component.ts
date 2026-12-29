import { ticketAlBorrar } from '../visitas/borrar-servicio';
import { mostrarFalla } from '../core/ui/mensajes';
import { Component, OnDestroy, ViewChild, AfterViewInit } from '@angular/core';
import { avisoBreve } from '../core/ui/aviso-breve';
import { puedeRegresarAProgramado } from './banio-regresar.util';
import { Subject, merge } from 'rxjs';
import { take, takeUntil } from 'rxjs/operators';
import { firstValueFrom } from 'rxjs';
import { BaniosService } from './banios.service';
import { PacientesService } from '../pacientes/pacientes.service';
import { ClientesService } from '../clientes/clientes.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { MatDialog } from '@angular/material/dialog';
import { BanioDialogComponent } from './banio-dialog.component';
import {
  AsignarPeluqueraData,
  AsignarPeluqueraDialogComponent,
  AsignarPeluqueraResultado,
} from './asignar-peluquera-dialog.component';
import { opcionesPeluquera } from './asignar-peluquera.util';
import { Peluquera, peluquerasRecientes } from './banio-rapido.util';
import { StaffUsuarioLike } from '../shared/admin/staff-picker.models';
import { BanioDetalleComponent } from './banio-detalle.component';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import Swal from '../core/ui/katzen-swal';
import { Banio } from '../shared/banio.model';
import { LoggerService } from '../core/logger.service';
import { LoadingService, LOADING_MESSAGES } from '../core/loading.service';
import { exportToCsv } from '../core/utils/csv-export.util';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_CONFIRM, ADMIN_DIALOG_DETAIL, ADMIN_DIALOG_FORM } from '../core/config/admin-ui.config';
import { CajaMovimientoDialogComponent } from '../finanzas/caja-movimiento-dialog.component';
import { PeriodoPreset, fechaEnRango, formatMoneyMx, resolverPeriodo } from '../core/utils/periodo-filtro.util';
import { VisitasService } from '../visitas/visitas.service';
import { VisitaDialogComponent } from '../visitas/visita-dialog.component';
import {
  etiquetaServiciosBanio,
  etiquetaTipoServicioBanioNuevo,
  leyendaCobroBanio,
  textoLeyendaCobroBanio,
} from './banio-tipos-servicio.util';
import { BanioListadoFila, banioFechaIso, banioListadoCoincideBusqueda } from './banio-listado-filtro.util';
import {
  VistaMesas,
  avanceMesa,
  duracionEsperada,
  haceCuanto,
  mensajeListoWhatsapp,
  minutosEnMesa,
  terminaAprox,
  tienePeluquera,
  vistaMesas,
} from './banio-mesas.util';
import { buildWhatsappUrl, normalizarTelefonoMx } from '../recordatorios/recordatorio-whatsapp.util';
import { diaLocal } from '../core/diagnostico/diagnostico.util';
import { ClasificadorAgenda, FiltroAgenda } from '../core/utils/agenda-filtros.util';
import { AgendaListadoState } from '../shared/admin/agenda-listado.state';

/** Baño en la agenda (2026-10-26): programado/en proceso por hacer; completado = hecho; pagado o en caja = pagado. */
export const CLASIFICADOR_BANIOS: ClasificadorAgenda<BanioListadoFila> = {
  fechaIso: (b) => String(b?.fecha_banio_iso || ''),
  horaOrden: (b) => String(b?.['hora_orden'] || ''),
  esPendiente: (b) => {
    const e = String(b?.estado || '').toLowerCase();
    return e !== 'completado' && e !== 'cancelado';
  },
  esHecho: (b) => String(b?.estado || '').toLowerCase() === 'completado',
  esPagado: (b) => !!b?.['pagado'] || !!b?.['cajaMovimientoId'],
};
import { formatLocalDateToIso, formatearFechaLocalEs } from '../shared/datepicker/datepicker.util';

@Component({
  selector: 'app-banios',
  templateUrl: './banios.component.html',
  styleUrls: ['./banios.component.css'],
})
export class BaniosComponent implements OnDestroy, AfterViewInit {
  private readonly destroy$ = new Subject<void>();
  private readonly recargar$ = new Subject<void>();
  displayedColumns: string[] = [
    'fecha_banio',
    'paciente',
    'tipo_servicio',
    'estado',
    'peluquero',
    'precio_total',
    'acciones',
  ];
  menuContext: any = null;
  /** Vista búsqueda: una sola tabla. Spec 085 B.1 */
  /** Filtros de agenda: Pendientes (secciones) · Hechos · Por cobrar · Pagados · Todos (2026-10-26). */
  readonly agenda = new AgendaListadoState<BanioListadoFila>(CLASIFICADOR_BANIOS, banioListadoCoincideBusqueda);

  /** Lista plana (Hechos, Por cobrar, Pagados, Todos o búsqueda). */
  get dataSource(): MatTableDataSource<any> {
    return this.agenda.plana as MatTableDataSource<any>;
  }
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  readonly pageSize = 50;
  // Mapeos para nombres
  pacientesMap: { [id: string]: string } = {};
  clientesMap: { [id: string]: string } = {};
  usuariosMap: { [id: string]: string } = {};
  private usuarios: StaffUsuarioLike[] = [];

  // Propiedades para estadísticas y loading
  loading = false;
  tablaInicializada = false;
  private baniosActivos: Banio[] = [];
  /** Todas las filas hidratadas (histórico); default = Hoy+Mañana; búsqueda = historial. Spec 085 B.1 */
  todasFilas: BanioListadoFila[] = [];
  /** Texto del buscador; vacío = Hoy + Mañana. */
  buscarTexto = '';
  /** Spec 025 — mes actual default; opcional semana. */
  periodoKpi: PeriodoPreset = 'este_mes';
  estadisticas = {
    totalHistorico: 0,
    delPeriodo: 0,
    programados: 0,
    en_proceso: 0,
    completados: 0,
    cancelados: 0,
    ingresosCobrados: 0,
    valorEstimado: 0,
    costosEstimados: 0,
    margenEstimado: 0,
    tamanoPequeno: 0,
    tamanoMediano: 0,
    tamanoGrande: 0,
    tamanoXl: 0,
    tamanoSinClasificar: 0,
  };

  constructor(
    private baniosService: BaniosService,
    private pacientesService: PacientesService,
    private clientesService: ClientesService,
    private usuariosService: UsuariosService,
    private dialog: MatDialog,
    private logger: LoggerService,
    private loadingService: LoadingService,
    private visitasService: VisitasService
  ) {}

  get modoBusqueda(): boolean {
    return !!this.buscarTexto.trim();
  }

  get vistaSecciones(): boolean {
    return this.agenda.vistaSecciones(this.buscarTexto);
  }

  get tituloListaPlana(): string {
    return this.agenda.tituloPlana(this.buscarTexto);
  }

  /** Spec 143 — en Pendientes el número ya está en el botón del filtro; solo se muestra en la lista plana. */
  get listadoMeta(): string {
    if (this.loading || !this.todasFilas.length || this.vistaSecciones) return '';
    return `${this.tituloListaPlana} · ${this.dataSource.data.length}`;
  }

  /** Spec 143 — reparto por tamaño en una sola línea del resumen. */
  get repartoTamanos(): { etiqueta: string; n: number }[] {
    const e = this.estadisticas;
    return [
      { etiqueta: 'Chico', n: e.tamanoPequeno },
      { etiqueta: 'Mediano', n: e.tamanoMediano },
      { etiqueta: 'Grande', n: e.tamanoGrande },
      { etiqueta: 'XL', n: e.tamanoXl },
      { etiqueta: 'Sin tamaño', n: e.tamanoSinClasificar },
    ].filter((t) => t.n > 0);
  }

  get todasFilasTieneDatos(): boolean {
    return this.todasFilas.length > 0;
  }

  get listaPlanaVacia(): boolean {
    return !this.loading && this.todasFilas.length > 0 && !this.dataSource.data.length;
  }

  trackSeccion(_: number, s: { id: string }): string {
    return s.id;
  }

  /** `irALista`: desde una tarjeta de números (abajo), sube a la lista. */
  cambiarFiltroAgenda(filtro: FiltroAgenda, irALista = false): void {
    this.agenda.filtro = filtro;
    this.aplicarVistaListado();
    if (irALista) {
      setTimeout(() =>
        document.querySelector('.agenda-filtros-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      );
    }
  }

  /** Baños de hoy/atrasados (o de la lista filtrada) que siguen sin costo. */
  get sinPrecioVisibles(): number {
    const filas = this.vistaSecciones
      ? this.agenda.secciones.filter((x) => x.id === 'hoy' || x.id === 'atrasados').flatMap((x) => x.filas)
      : this.dataSource.data;
    return filas.filter((banio) => leyendaCobroBanio(banio) === 'falta_precio' && banio?.estado !== 'cancelado').length;
  }

  leyendaCobro(banio: { precio_total?: number | null; pagado?: boolean }): string {
    return textoLeyendaCobroBanio(leyendaCobroBanio(banio));
  }

  faltaPrecio(banio: { precio_total?: number | null }): boolean {
    return leyendaCobroBanio(banio) === 'falta_precio';
  }

  /**
   * Tarjeta de celular (spec 096): una sola acción visible según el momento del baño.
   * Lo demás queda en ⋮ con texto.
   */
  accionPrincipalBanio(banio: any): { tipo: 'precio' | 'iniciar' | 'listo' | 'ver'; label: string; icon: string } {
    const estado = String(banio?.estado || '');
    // 2026-10-27 — el precio se pone al final: «Iniciar» no lo pide; se pregunta al terminar/cobrar.
    if (estado === 'programado') {
      return { tipo: 'iniciar', label: 'Iniciar baño', icon: 'play_arrow' };
    }
    // Etapa A (2026-10-27): un toque termina el baño y abre Cobrar con el baño (y su domicilio) ya en el ticket.
    if (
      (estado === 'en_proceso' || estado === 'completado') &&
      !banio?.visitaId &&
      !banio?.pagado &&
      !banio?.cajaMovimientoId
    ) {
      return {
        tipo: 'listo',
        label: estado === 'completado' ? 'Cobrar' : 'Terminar y cobrar',
        icon: 'point_of_sale',
      };
    }
    return { tipo: 'ver', label: 'Ver detalle', icon: 'visibility' };
  }

  ejecutarAccionPrincipalBanio(banio: any, event?: Event): void {
    event?.stopPropagation();
    switch (this.accionPrincipalBanio(banio).tipo) {
      case 'precio':
        this.editarBanio(banio);
        return;
      case 'iniciar':
        this.cambiarEstado(banio, 'en_proceso');
        return;
      case 'listo':
        void this.terminarYCobrar(banio);
        return;
      default:
        this.verBanio(banio);
    }
  }

  readonly nombreMes = new Date().toLocaleDateString('es-MX', { month: 'long' });

  /** Spec 143 — pestañas: el día por peluquera, o la agenda e historial completos. */
  vistaPel: 'hoy' | 'historial' = 'hoy';
  mesas: VistaMesas<BanioListadoFila> = vistaMesas([], diaLocal());
  ahora = new Date();
  private relojMesas: ReturnType<typeof setInterval> | null = null;
  /** Raza · peso de cada mascota y teléfono/nombre de cada dueño, para la tarjeta de la mesa. */
  pacientesInfo: { [id: string]: { raza?: string; peso?: string | number; especie?: string } } = {};
  clientesContacto: { [id: string]: { nombre: string; telefono: string } } = {};

  readonly tamanoCorto: Record<string, string> = { pequeno: 'CH', mediano: 'M', grande: 'G', xl: 'XL' };

  trackFilaMesa(_: number, f: { id?: string }): string {
    return String(f?.id || _);
  }

  trackMesa(_: number, m: { clave: string }): string {
    return m.clave;
  }

  private actualizarMesas(): void {
    this.ahora = new Date();
    this.mesas = vistaMesas(this.todasFilas, diaLocal(), this.ahora);
  }

  private iniciarRelojMesas(): void {
    if (this.relojMesas) return;
    // Cada minuto se mueve la barra «35 de 60 min» sin volver a leer la base.
    this.relojMesas = setInterval(() => this.actualizarMesas(), 60000);
  }

  descripcionMascota(b: any): string {
    const info = this.pacientesInfo[b?.paciente_id] || {};
    const peso =
      info.peso !== undefined && info.peso !== null && String(info.peso).trim() !== '' ? `${info.peso} kg` : '';
    return [info.raza || info.especie || '', peso].filter(Boolean).join(' · ');
  }

  esGato(b: any): boolean {
    return /gat|felin/i.test(String(this.pacientesInfo[b?.paciente_id]?.especie || ''));
  }

  alergiasDe(b: any): string[] {
    return (Array.isArray(b?.alergias_conocidas) ? b.alergias_conocidas : [])
      .map(String)
      .filter((a: string) => a.trim());
  }

  caracterDe(b: any): { texto: string; tono: 'aviso' | 'alerta' } | null {
    const c = String(b?.comportamiento || '');
    if (c === 'agresivo') return { texto: 'Agresivo · usar bozal', tono: 'alerta' };
    if (c === 'nervioso') return { texto: 'Nervioso', tono: 'aviso' };
    return null;
  }

  minutosMesa(b: any): number {
    return minutosEnMesa(b, this.ahora);
  }

  duracionMesa(b: any): number {
    return duracionEsperada(b);
  }

  avanceDe(b: any): number {
    return avanceMesa(b, this.ahora);
  }

  terminaDe(b: any): string | null {
    return terminaAprox(b, this.ahora);
  }

  haceDe(ms: number | undefined): string {
    return haceCuanto(ms, this.ahora);
  }

  listoHace(b: any): string {
    const t = Date.parse(String(b?.tiempo_fin || ''));
    return Number.isFinite(t) ? haceCuanto(t, this.ahora) : '';
  }

  get nombresEntregados(): string {
    const e = this.mesas.entregados;
    const nombres = e
      .slice(0, 4)
      .map((f) => String(f.paciente || ''))
      .filter(Boolean);
    const mas = e.length > 4 ? ` y ${e.length - 4} más` : '';
    const cobrado = this.mesas.kpis.cobrado ? ` · ${this.formatMoney(this.mesas.kpis.cobrado)} cobrado` : '';
    return nombres.join(', ') + mas + cobrado;
  }

  primerNombreDueno(b: any): string {
    const n = this.clientesContacto[b?.cliente_id]?.nombre || '';
    return n.split(/\s+/)[0] || 'el dueño';
  }

  urlAvisoWhatsapp(b: any): string | null {
    const c = this.clientesContacto[b?.cliente_id];
    const tel = normalizarTelefonoMx(c?.telefono || '');
    if (!tel) return null;
    return buildWhatsappUrl(tel, mensajeListoWhatsapp(c?.nombre || '', String(b?.paciente || '')));
  }

  get resumenHoy(): string {
    const total = this.mesas.mesas.reduce((s, m) => s + m.total, 0) + this.mesas.sinPeluquera.length;
    const nombres = this.mesas.mesas.map((m) => m.nombre.split(/\s+/)[0]);
    const quien = nombres.length ? ' · ' + nombres.join(' y ') : '';
    return total ? `${total} ${total === 1 ? 'mascota' : 'mascotas'} hoy${quien}` : 'Sin baños agendados para hoy';
  }

  /** Ya está en la clínica esperando turno. */
  async marcarLlegada(b: any, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (!b?.id) return;
    try {
      await this.baniosService.marcarLlegada(b.id);
      void avisoBreve(`${b.paciente || 'La mascota'} ya llegó`);
      this.cargarBanios();
    } catch (error) {
      this.logger.error('Error al marcar llegada:', error);
      mostrarFalla(error, 'marcar llegada');
    }
  }

  empezar(b: any, event?: Event): void {
    event?.stopPropagation();
    this.cambiarEstado(b, 'en_proceso');
  }

  /**
   * «Listo, avisar al dueño»: pide precio si falta, pasa a «Para entregar» (y a Cobrar → por cobrar hoy)
   * y abre WhatsApp con el mensaje. Se cobra al entregar.
   */
  async listoYAvisar(b: any, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (!b?.id) return;
    const conPrecio = await this.pedirPrecioSiFalta(b);
    if (!conPrecio) return;
    try {
      await this.baniosService.cambiarEstadoBanio(b.id, 'completado');
    } catch (error) {
      this.logger.error('Error al terminar baño:', error);
      mostrarFalla(error, 'terminar baño');
      return;
    }
    const url = this.urlAvisoWhatsapp(b);
    if (url) {
      await this.avisarPorWhatsapp(b, url);
    } else {
      void avisoBreve('Listo para entregar', 'El dueño no tiene celular guardado: avísale por teléfono.', 4000);
      this.cargarBanios();
    }
  }

  async avisarPorWhatsapp(b: any, url?: string | null, event?: Event): Promise<void> {
    event?.stopPropagation();
    const destino = url || this.urlAvisoWhatsapp(b);
    if (!destino || !b?.id) {
      void avisoBreve('Sin celular', 'Este dueño no tiene celular guardado. Agrégalo en Clientes.', 4000);
      return;
    }
    const ventana = window.open(destino, '_blank', 'noopener');
    if (!ventana) {
      void avisoBreve('Listo para entregar', 'Toca «Avisar por WhatsApp» para abrir el mensaje.', 4000);
      this.cargarBanios();
      return;
    }
    try {
      await this.baniosService.marcarAvisado(b.id);
      void avisoBreve(`Avisado a ${this.primerNombreDueno(b)}`);
    } catch (error) {
      this.logger.error('Error al guardar aviso:', error);
    }
    this.cargarBanios();
  }

  entregarYCobrar(b: any, event?: Event): void {
    event?.stopPropagation();
    void this.terminarYCobrar(b);
  }

  asignarPeluquera(b: any, event?: Event): void {
    event?.stopPropagation();
    const hoy = new Date();
    const hace60 = formatLocalDateToIso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 60));
    const data: AsignarPeluqueraData = {
      mascota: b.paciente,
      detalle: `${b.fecha_banio} · ${b.hora_banio} · ${b.tipo_servicio_texto}`,
      actual: tienePeluquera(b) ? { id: b.peluquero_id || '', nombre: b.peluquero || '' } : null,
      opciones: opcionesPeluquera(this.usuarios, peluquerasRecientes(this.todasFilas, hace60), b, this.todasFilas),
    };
    this.dialog
      .open(AsignarPeluqueraDialogComponent, { ...ADMIN_DIALOG_CONFIRM, data })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((r?: AsignarPeluqueraResultado) => {
        if (r) void this.guardarPeluquera(b, r.peluquera);
      });
  }

  private async guardarPeluquera(b: any, p: Peluquera | null): Promise<void> {
    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      await this.baniosService.actualizarBanio(b.id, { peluquero_id: p?.id || '', peluquero: p?.nombre || '' });
      void avisoBreve(p ? `${p.nombre} baña a ${b.paciente}` : `${b.paciente} quedó sin peluquera`);
      this.cargarBanios();
    } catch (error) {
      this.logger.error('Error al asignar peluquera:', error);
      mostrarFalla(error, 'asignar a la peluquera');
    } finally {
      this.loadingService.hide();
    }
  }

  readonly tienePeluquera = tienePeluquera;

  puedeAsignarPeluquera(b: any): boolean {
    return !!b && b.estado !== 'cancelado';
  }

  /** Filas visibles para CSV (lo que se ve con el filtro o la búsqueda actual). */
  get filasVisiblesCsv(): BanioListadoFila[] {
    return this.agenda.visibles;
  }

  /** Spec 132 — si su ticket se borró, el menú deja volver a mandarlo a cobrar. */
  abrirMenu(fila: any): void {
    this.menuContext = fila;
    void this.visitasService.olvidarTicketBorrado(fila);
  }

  ngAfterViewInit(): void {
    // Paginador solo en modo búsqueda; se enlaza en aplicarVistaListado.
    setTimeout(() => {
      this.cargarDatosIniciales();
    }, 100);
  }

  cargarDatosIniciales() {
    this.clientesService
      .getClientes()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (clientes) => {
          (clientes || []).forEach((c: { id: string; nombre?: string; nombreCliente?: string }) => {
            this.clientesMap[c.id] = c.nombre || c.nombreCliente || 'N/P';
            this.clientesContacto[c.id] = {
              nombre: String(c.nombre || c.nombreCliente || ''),
              telefono: String((c as { telefono?: unknown }).telefono ?? ''),
            };
          });
          this.pacientesService
            .getPacientes()
            .pipe(takeUntil(this.destroy$))
            .subscribe({
              next: (pacientes) => {
                (pacientes || []).forEach((p: { id: string; nombre?: string }) => {
                  this.pacientesMap[p.id] = p.nombre ? p.nombre : 'N/P';
                  const pp = p as { raza?: string; peso?: string | number; especie?: string };
                  this.pacientesInfo[p.id] = { raza: pp.raza, peso: pp.peso, especie: pp.especie };
                });
                this.usuariosService
                  .getUsuarios()
                  .pipe(takeUntil(this.destroy$))
                  .subscribe({
                    next: (usuarios) => {
                      this.usuarios = usuarios || [];
                      (usuarios || []).forEach((u: { id: string; nombre?: string }) => {
                        this.usuariosMap[u.id] = u.nombre ? u.nombre : 'N/P';
                      });
                      this.cargarBanios();
                    },
                    error: (error) => this.handleLoadError(error, () => this.cargarDatosIniciales()),
                  });
              },
              error: (error) => this.handleLoadError(error, () => this.cargarDatosIniciales()),
            });
        },
        error: (error) => this.handleLoadError(error, () => this.cargarDatosIniciales()),
      });
  }

  private handleLoadError(error: unknown, retry: () => void): void {
    this.logger.error('Error al cargar datos de baños:', error);
    this.loading = false;
    mostrarFalla(error, 'cargar banios', { reintentar: true }).then((result) => {
      if (result.isConfirmed) {
        retry();
      }
    });
  }

  ngOnDestroy() {
    if (this.relojMesas) clearInterval(this.relojMesas);
    this.destroy$.next();
    this.destroy$.complete();
  }

  cargarBanios() {
    this.recargar$.next(); // Spec 155: una sola escucha viva por lista
    this.loading = true;
    this.baniosService
      .getBanios()
      .pipe(takeUntil(merge(this.recargar$, this.destroy$)))
      .subscribe({
        next: (banios) => {
          try {
            const baniosActivos = (banios || []).filter((b: { activo?: boolean }) => b.activo !== false);
            const nuevosDatos: BanioListadoFila[] = baniosActivos.map((banio: any) => {
              const fechaIso = banioFechaIso(banio.fecha_banio, banio.created_at);
              return {
                ...banio,
                paciente: this.pacientesMap[banio.paciente_id] || 'N/P',
                cliente: this.clientesMap[banio.cliente_id] || 'N/P',
                peluquero: banio.peluquero || this.usuariosMap[banio.peluquero_id] || 'N/P',
                fecha_banio_iso: fechaIso,
                fecha_banio: this.formatearFecha(banio.fecha_banio || banio.created_at),
                hora_banio: this.formatearHora(banio.hora_banio),
                hora_orden: String(banio.hora_banio || ''),
                tipo_servicio_texto:
                  etiquetaServiciosBanio(banio) ||
                  etiquetaTipoServicioBanioNuevo(banio.tipo_servicio) ||
                  this.formatearTextoSeguro(banio.tipo_servicio),
                estado_texto: this.formatearTextoSeguro(banio.estado),
              };
            });
            this.baniosActivos = baniosActivos as Banio[];
            this.todasFilas = nuevosDatos;
            this.actualizarMesas();
            this.iniciarRelojMesas();
            this.actualizarTablaSegura();
            this.calcularEstadisticas();
            this.loading = false;
          } catch (error) {
            this.logger.error('❌ Error al procesar datos de baños:', error);
            this.loading = false;
            mostrarFalla(error, 'cargar banios');
          }
        },
        error: (error) => {
          this.logger.error('❌ Error al cargar baños:', error);
          this.loading = false;
          mostrarFalla(error, 'cargar banios', { reintentar: true }).then((result) => {
            if (result.isConfirmed) {
              this.cargarBanios();
            }
          });
        },
      });
  }

  /** Pendientes por secciones (default) o lista filtrada / búsqueda (2026-10-26). */
  private aplicarVistaListado(): void {
    this.agenda.aplicar(this.todasFilas, this.buscarTexto);
    if (this.vistaSecciones) return;
    // El paginador aparece con *ngIf; enlazar en el siguiente tick.
    setTimeout(() => {
      if (this.paginator) {
        this.dataSource.paginator = this.paginator;
        this.paginator.firstPage();
      }
    });
  }

  private actualizarTablaSegura() {
    try {
      this.aplicarVistaListado();
    } catch (error) {
      this.logger.error('❌ Error al actualizar tabla:', error);
    }
    this.tablaInicializada = true;
  }

  setPeriodoKpi(preset: 'este_mes' | '30d'): void {
    this.periodoKpi = preset;
    this.calcularEstadisticas();
  }

  formatMoney(n: number): string {
    return formatMoneyMx(n, 0);
  }

  get periodoKpiLabel(): string {
    return resolverPeriodo(this.periodoKpi).label;
  }

  /**
   * Fuente primaria: campos del baño (`precio_total`, `pagado`, estado).
   * - Valor estimado / ingresos brutos: suma `precio_total` de no cancelados (aunque no haya caja).
   * - Ingresos cobrados: pagado o vinculado a caja.
   * - Ganancia (margen): ingresos − `costoEstimado` automático (tarifas Finanzas / background).
   *   Sin costo guardado → ese baño no suma a costos (margen ≈ ingreso; N/A parcial).
   *   Staff no edita costo en el diálogo (085).
   */
  calcularEstadisticas(): void {
    const banios = this.baniosActivos || [];
    const rango = resolverPeriodo(this.periodoKpi);
    const delPeriodo = banios.filter((b) => fechaEnRango(b.fecha_banio || b.created_at, rango));
    const noCancel = delPeriodo.filter((b) => b.estado !== 'cancelado');

    this.estadisticas.totalHistorico = banios.length;
    this.estadisticas.delPeriodo = delPeriodo.length;
    this.estadisticas.programados = delPeriodo.filter((b) => b.estado === 'programado').length;
    this.estadisticas.en_proceso = delPeriodo.filter((b) => b.estado === 'en_proceso').length;
    this.estadisticas.completados = delPeriodo.filter((b) => b.estado === 'completado').length;
    this.estadisticas.cancelados = delPeriodo.filter((b) => b.estado === 'cancelado').length;

    this.estadisticas.valorEstimado = noCancel.reduce((sum, b) => sum + (Number(b.precio_total) || 0), 0);
    this.estadisticas.ingresosCobrados = noCancel
      .filter((b) => b.pagado || !!b.cajaMovimientoId)
      .reduce((sum, b) => sum + (Number(b.precio_total) || 0), 0);
    this.estadisticas.costosEstimados = noCancel.reduce((sum, b) => {
      if (b.costoEstimado == null || Number.isNaN(Number(b.costoEstimado))) return sum;
      return sum + Number(b.costoEstimado);
    }, 0);
    // Margen sobre valor de venta del período (no solo cobrados), para que
    // costo=venta → $0 sin ocultar que hubo ingreso bruto = valorEstimado.
    this.estadisticas.margenEstimado = this.estadisticas.valorEstimado - this.estadisticas.costosEstimados;

    const noCancelPeriodo = delPeriodo.filter((b) => b.estado !== 'cancelado');
    this.estadisticas.tamanoPequeno = noCancelPeriodo.filter((b) => b.tamano_perro === 'pequeno').length;
    this.estadisticas.tamanoMediano = noCancelPeriodo.filter((b) => b.tamano_perro === 'mediano').length;
    this.estadisticas.tamanoGrande = noCancelPeriodo.filter((b) => b.tamano_perro === 'grande').length;
    this.estadisticas.tamanoXl = noCancelPeriodo.filter((b) => b.tamano_perro === 'xl').length;
    this.estadisticas.tamanoSinClasificar = noCancelPeriodo.filter((b) => !b.tamano_perro).length;
  }

  formatearFecha(fecha: any): string {
    return formatearFechaLocalEs(fecha) || 'N/P';
  }

  formatearHora(hora: any): string {
    if (!hora) return 'N/P';

    try {
      if (typeof hora === 'string') {
        // Si es formato 24h, convertirlo a 12h
        const [horas, minutos] = hora.split(':');
        const horaNum = parseInt(horas);
        const ampm = horaNum >= 12 ? 'PM' : 'AM';
        const hora12 = horaNum % 12 || 12;
        return `${hora12}:${minutos} ${ampm}`;
      }
      return hora.toString();
    } catch (error) {
      return 'N/P';
    }
  }

  // Evitar pipes personalizados inexistentes en template, normalizar texto
  private formatearTextoSeguro(valor: any): string {
    try {
      const texto = (valor || '').toString();
      // Reemplazar guiones bajos por espacios y capitalizar palabras
      const limpio = texto.replace(/_/g, ' ');
      return limpio.charAt(0).toUpperCase() + limpio.slice(1);
    } catch {
      return 'N/P';
    }
  }

  aplicarFiltro(event: Event) {
    this.buscarTexto = (event.target as HTMLInputElement).value || '';
    this.aplicarVistaListado();
  }

  abrirModalBanio(banio: any = null) {
    // Si es un baño existente (edición), abrir directamente
    if (banio && banio.id) {
      const dialogRef = this.dialog.open(BanioDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        panelClass: ['admin-dialog-panel', 'banio-dialog-container'],
        data: banio,
      });

      dialogRef
        .afterClosed()
        .pipe(takeUntil(this.destroy$))
        .subscribe((result) => {
          if (result) {
            this.loadingService.hide();
            this.cargarBanios();
            if (result?.created && result?.id) {
              void this.ofertarTicketTrasAlta(result.id);
            }
          }
        });
    } else {
      const dialogRef = this.dialog.open(BanioDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        panelClass: ['admin-dialog-panel', 'banio-dialog-container'],
        // Spec 146: desde el alta rápida llega la mascota ya elegida.
        data: banio || {},
      });

      dialogRef
        .afterClosed()
        .pipe(takeUntil(this.destroy$))
        .subscribe((result) => {
          if (result) {
            this.loadingService.hide();
            this.cargarBanios();
            if (result?.created && result?.id) {
              void this.ofertarTicketTrasAlta(result.id);
            }
          }
        });
    }
  }

  verBanio(banio: any) {
    this.verDetalleBanio(banio);
  }

  editarBanio(banio: any) {
    const dialogRef = this.dialog.open(BanioDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      panelClass: ['admin-dialog-panel', 'banio-dialog-container'],
      data: banio,
    });
    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result === true) {
          this.loadingService.hide();
          this.cargarBanios();
        }
      });
  }

  async eliminarBanio(banio: any): Promise<void> {
    const ticket = await ticketAlBorrar(this.visitasService, `Katzen/Banios/${banio.id}`);
    if (!ticket) return;
    Swal.fire({
      title: '¿Borrar este baño?',
      text: `El baño de ${banio.paciente} se ocultará del listado. Los datos se conservan.${ticket.aviso}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Sí, borrar',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.isConfirmed) {
        this.loadingService.show();
        ticket
          .quitar()
          .then(() => this.baniosService.bajaLogicaBanio(banio.id))
          .then(() => {
            this.loadingService.hide();
            setTimeout(() => {
              void avisoBreve('Borrado', 'El baño ha sido borrado correctamente');
              this.cargarBanios();
            }, 0);
          })
          .catch((error) => {
            this.logger.error('Error al dar de baja baño:', error);
            this.loadingService.hide();
            setTimeout(() => mostrarFalla(error, 'eliminar banio'), 0);
          });
      }
    });
  }

  /** 2026-10-30 — deshacer «Iniciar» por error. */
  puedeRegresar(banio: any): boolean {
    return puedeRegresarAProgramado(banio);
  }

  regresarAProgramado(banio: any): void {
    if (!puedeRegresarAProgramado(banio)) return;
    this.cambiarEstado(banio, 'programado');
  }

  cambiarEstado(banio: any, nuevoEstado: string) {
    this.loadingService.show();
    this.baniosService
      .cambiarEstadoBanio(banio.id, nuevoEstado as any)
      .then(() => {
        this.loadingService.hide();
        setTimeout(() => {
          // 2026-10-30 — aviso breve (sin OK).
          if (nuevoEstado === 'completado') {
            void avisoBreve('Listo para mostrador', 'Aparece en Cobrar → Por cobrar hoy.', 3000);
          } else if (nuevoEstado === 'en_proceso') {
            void avisoBreve('Baño iniciado');
          } else if (nuevoEstado === 'programado') {
            void avisoBreve('Regresó a programado', 'Se puede iniciar de nuevo.');
          } else {
            void avisoBreve('Estado actualizado');
          }
          this.cargarBanios();
        }, 0);
      })
      .catch((error) => {
        this.logger.error('Error al cambiar estado:', error);
        this.loadingService.hide();
        setTimeout(() => mostrarFalla(error, 'cambiar estado banio'), 0);
      });
  }

  /**
   * Etapa A (2026-10-27) — «Terminar y cobrar»: marca el baño como completado y lo pasa al
   * ticket del día (con su línea de domicilio si tiene), abriendo Cobrar. Antes eran 2 pantallas.
   */
  /**
   * 2026-10-27 — el precio se pone al final. Si falta, lo pregunta aquí mismo y lo guarda.
   * Devuelve el baño con precio, o null si cancelaron.
   */
  async pedirPrecioSiFalta(banio: Banio): Promise<Banio | null> {
    if (Number(banio?.precio_total) > 0) return banio;
    const nombre = this.pacientesMap[banio.paciente_id] || banio.paciente || 'la mascota';
    const res = await Swal.fire({
      title: `¿Cuánto se cobra por ${nombre}?`,
      input: 'number',
      inputLabel: 'Precio del baño',
      inputPlaceholder: '$',
      inputAttributes: { min: '1', step: '1', inputmode: 'numeric' },
      showCancelButton: true,
      confirmButtonText: 'Guardar precio',
      cancelButtonText: 'Cancelar',
      inputValidator: (v: string) => (Number(v) > 0 ? null : 'Escribe el precio'),
    });
    if (!res.isConfirmed) return null;
    const precio = Math.round(Number(res.value) * 100) / 100;
    try {
      await this.baniosService.actualizarBanio(banio.id!, {
        precio_total: precio,
        precio_base: precio,
      } as Partial<Banio>);
    } catch (error) {
      this.logger.error('Error al guardar precio del baño:', error);
      mostrarFalla(error, 'guardar el precio');
      return null;
    }
    return { ...banio, precio_total: precio, precio_base: precio };
  }

  async terminarYCobrar(banio: Banio): Promise<void> {
    if (!banio?.id) return;
    if (banio.visitaId || banio.pagado || banio.cajaMovimientoId) {
      Swal.fire({
        icon: 'info',
        title: 'Ya en cobro',
        text: 'Este baño ya está en un ticket o pagado. Revisa Cobrar.',
      });
      return;
    }
    const conPrecio = await this.pedirPrecioSiFalta(banio);
    if (!conPrecio) return;
    banio = conPrecio;
    if (banio.estado !== 'completado') {
      try {
        await this.baniosService.cambiarEstadoBanio(banio.id, 'completado');
      } catch (error) {
        this.logger.error('Error al terminar baño:', error);
        mostrarFalla(error, 'terminar baño');
        return;
      }
    }
    await this.agregarAVisita({ ...banio, estado: 'completado' });
  }

  /** Spec 085 — marca completado para que entre a la cola de mostrador (sin cobrar aún). */
  async marcarListoParaCobrar(banio: Banio): Promise<void> {
    if (!banio?.id) return;
    if (banio.visitaId || banio.pagado || banio.cajaMovimientoId) {
      Swal.fire({
        icon: 'info',
        title: 'Ya en cobro',
        text: 'Este baño ya está en ticket o pagado. Revisa Cobrar.',
      });
      return;
    }
    const conPrecio = await this.pedirPrecioSiFalta(banio);
    if (!conPrecio) return;
    this.cambiarEstado(conPrecio, 'completado');
  }

  /**
   * @deprecated 2026-10-26 — marcaba «pagado» sin registrar el dinero en caja (el corte no lo veía).
   * El menú usa `registrarEnCaja`, que crea el movimiento y luego marca pagado.
   */
  marcarComoPagado(banio: any) {
    if (banio?.visitaId) {
      Swal.fire({
        icon: 'info',
        title: 'Se cobra en su ticket',
        text: 'Este baño ya está en el ticket del cliente. Cóbralo desde Cobrar.',
      });
      return;
    }
    this.loadingService.show();
    this.baniosService
      .marcarComoPagado(banio.id)
      .then(() => {
        this.loadingService.hide();
        setTimeout(() => {
          void avisoBreve('Pagado', 'El baño ha sido marcado como pagado');
          this.cargarBanios();
        }, 0);
      })
      .catch((error) => {
        this.logger.error('Error al marcar como pagado:', error);
        this.loadingService.hide();
        setTimeout(() => mostrarFalla(error, 'No se pudo marcar como pagado'), 0);
      });
  }

  /** Spec 018: registrar cobro en caja y vincular cajaMovimientoId. */
  registrarEnCaja(banio: Banio): void {
    if (!banio?.id) return;
    if (banio.cajaMovimientoId) {
      Swal.fire({
        icon: 'info',
        title: 'Ya está cobrado',
        text: 'Este baño ya se registró en la caja. No lo cobres otra vez.',
      });
      return;
    }
    if (banio.visitaId) {
      Swal.fire({
        icon: 'info',
        title: 'Se cobra en su ticket',
        text: 'Este baño ya está en el ticket del cliente. Cóbralo desde Cobrar.',
      });
      return;
    }
    const metodo = (banio.metodo_pago || 'efectivo') as 'efectivo' | 'tarjeta' | 'transferencia';
    const tipoServ = String(banio.tipo_servicio || '').toLowerCase();
    const categoriaCaja = tipoServ.includes('corte') ? ('corte' as const) : ('banio' as const);
    const ref = this.dialog.open(CajaMovimientoDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      width: '640px',
      disableClose: true,
      data: {
        // Sin fechaDefault: el cobro va al día en que entra el dinero (hoy), no al del servicio (2026-10-26).
        banioId: banio.id,
        concepto: `Baño · ${banio.paciente || 'paciente'} · ${etiquetaServiciosBanio(banio) || banio.tipo_servicio || 'servicio'}`,
        monto: Number(banio.precio_total) || 0,
        metodoPago: metodo,
        notas: banio.observaciones || '',
        categoria: categoriaCaja,
        costoAsociado:
          banio.costoEstimado != null && !Number.isNaN(Number(banio.costoEstimado))
            ? Number(banio.costoEstimado)
            : undefined,
        plantillaCostoId: banio.plantillaCostoId || undefined,
      },
    });
    ref
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe(async (result) => {
        const movId = result?.movimientoId || (result?.ok && result?.movimientoId);
        if (!result || (!result.ok && !result.movimientoId)) return;
        const id = result.movimientoId as string | undefined;
        if (!id) return;
        this.loadingService.show(LOADING_MESSAGES.updating);
        try {
          await this.baniosService.actualizarBanio(banio.id!, {
            cajaMovimientoId: id,
            pagado: true,
            metodo_pago: metodo,
          });
          this.cargarBanios();
        } catch (error) {
          this.logger.error('Error al vincular baño→caja:', error);
          mostrarFalla(error, 'vincular baño a caja');
        } finally {
          this.loadingService.hide();
        }
      });
  }

  /** Spec 045/046/085 — tras crear baño, ofrecer enviarlo a mostrador con el precio designado. */
  private async ofertarTicketTrasAlta(banioId: string): Promise<void> {
    const id = String(banioId || '').trim();
    if (!id) return;

    let banio = this.baniosActivos.find((b) => b.id === id);
    if (!banio) {
      try {
        banio = (await firstValueFrom(this.baniosService.getBanioById(id).pipe(take(1)))) || undefined;
      } catch {
        banio = undefined;
      }
    }
    const precio = Number(banio?.precio_total) || 0;
    if (!(precio > 0) || banio?.pagado) return;
    const nota = String(banio?.observaciones || '').trim();
    const ask = await Swal.fire({
      icon: 'question',
      title: '¿Enviar a mostrador?',
      html:
        `El baño quedó con precio <strong>${precio > 0 ? '$' + precio.toFixed(0) : 'por definir'}</strong>.` +
        ' Si confirmas, se agrega al <strong>ticket de Cobrar</strong> con ese monto' +
        (nota
          ? ' y mostrador verá tu <strong>nota</strong> (medicamento / cuidado).'
          : '. También aparecerá en «Por cobrar hoy» aunque digas que no.'),
      showCancelButton: true,
      confirmButtonText: 'Sí, enviar a cobrar',
      cancelButtonText: 'Solo quedó registrado',
    });
    if (!ask.isConfirmed) return;

    if (!banio?.id) {
      Swal.fire('Baño guardado', 'Para cobrarlo, usa el botón de cobro en la lista.', 'info');
      return;
    }
    await this.agregarAVisita(banio);
  }

  /** Spec 032: baño sin cobro → ticket de visita. */
  async agregarAVisita(banio: Banio): Promise<void> {
    if (!banio?.id) return;
    if (!(Number(banio.precio_total) > 0)) {
      const conPrecio = await this.pedirPrecioSiFalta(banio);
      if (!conPrecio) return;
      banio = conPrecio;
    }
    if (banio.cajaMovimientoId || banio.pagado) {
      Swal.fire({
        icon: 'info',
        title: 'Ya cobrado',
        text: 'Este baño ya está pagado.',
      });
      return;
    }
    if ((banio as Banio & { visitaId?: string }).visitaId) {
      Swal.fire({
        icon: 'info',
        title: 'Ya está en un ticket',
        text: 'Este baño ya está en el ticket del cliente. Ábrelo desde Cobrar.',
      });
      return;
    }
    const clienteId = banio.cliente_id || '';
    if (!clienteId) {
      Swal.fire('Falta el dueño', 'Esta mascota no tiene dueño en su ficha. Agrégalo en Pacientes.', 'warning');
      return;
    }
    const tipoServ = String(banio.tipo_servicio || '').toLowerCase();
    const categoria = tipoServ.includes('corte') ? ('corte' as const) : ('banio' as const);
    let monto = Number(banio.precio_total) || 0;
    if (!(monto > 0)) {
      const ask = await Swal.fire({
        icon: 'question',
        title: 'Monto del baño',
        input: 'number',
        inputLabel: '¿Cuánto se cobrará por este servicio en el ticket?',
        inputAttributes: { min: '0.01', step: '0.01' },
        inputValue: '',
        showCancelButton: true,
        confirmButtonText: 'Agregar a cuenta',
        cancelButtonText: 'Cancelar',
        inputValidator: (value) => {
          const n = Number(value);
          if (!(n > 0)) return 'Ingresa un monto mayor a 0';
          return null;
        },
      });
      if (!ask.isConfirmed) return;
      monto = Number(ask.value);
    }
    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      const { visitaId } = await this.visitasService.agregarServicioAVisita({
        cliente_id: clienteId,
        cliente: banio.cliente || this.clientesMap[clienteId] || '',
        paciente_id: banio.paciente_id,
        paciente: banio.paciente || '',
        descripcion: `Baño · ${banio.paciente || 'paciente'} · ${etiquetaServiciosBanio(banio) || banio.tipo_servicio || 'servicio'}`,
        monto,
        categoria,
        banioId: banio.id,
        fecha: banio.fecha_banio || undefined,
      });
      await this.baniosService.actualizarBanio(banio.id, { visitaId });
      const visita = await this.visitasService.getVisita(visitaId);
      this.dialog.open(VisitaDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        data: { visita: visita || undefined },
      });
      Swal.fire({ icon: 'success', title: 'Agregado al ticket', timer: 1400, showConfirmButton: false });
      this.cargarBanios();
    } catch (error) {
      this.logger.error('Error baño→visita:', error);
      mostrarFalla(error, 'agregar a visita');
    } finally {
      this.loadingService.hide();
    }
  }

  getEstadoColor(estado: string): string {
    switch (estado) {
      case 'programado':
        return '#2196f3'; // Azul
      case 'en_proceso':
        return '#ff9800'; // Naranja
      case 'completado':
        return '#4caf50'; // Verde
      case 'cancelado':
        return '#f44336'; // Rojo
      default:
        return '#9e9e9e'; // Gris
    }
  }

  getTipoServicioIcon(tipo: string): string {
    switch (tipo) {
      case 'baño_básico':
        return 'shower';
      case 'baño_completo':
        return 'spa';
      case 'corte_pelo':
        return 'content_cut';
      case 'corte_uñas':
        return 'scissors';
      case 'deslanado':
        return 'brush';
      case 'tratamiento_especial':
        return 'healing';
      default:
        return 'pets';
    }
  }

  verDetalleBanio(banio: any) {
    const dialogRef = this.dialog.open(BanioDetalleComponent, {
      ...ADMIN_DIALOG_DETAIL,
      data: banio,
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {});
  }

  /** Exporta lo visible con el filtro o la búsqueda actual; «Todos» exporta el historial. */
  exportarCsv(): void {
    const rows = this.filasVisiblesCsv;
    if (!rows.length) {
      Swal.fire(
        'Sin datos',
        this.modoBusqueda
          ? 'No hay baños que coincidan con la búsqueda.'
          : 'No hay baños en esta lista para exportar. Cambia el filtro o busca en el historial.',
        'info'
      );
      return;
    }
    const sufijo = this.modoBusqueda ? 'busqueda' : this.agenda.filtro;
    exportToCsv(`banios_${sufijo}_${Date.now()}`, rows, [
      { header: 'Fecha', value: (row) => row.fecha_banio || '' },
      { header: 'Hora', value: (row) => row.hora_banio || '' },
      { header: 'Paciente', value: (row) => row.paciente || '' },
      { header: 'Cliente', value: (row) => row.cliente || '' },
      { header: 'Tipo servicio', value: (row) => row.tipo_servicio || '' },
      { header: 'Estado', value: (row) => row.estado || '' },
      { header: 'Peluquero', value: (row) => row.peluquero || '' },
      { header: 'Precio', value: (row) => Number(row['precio_total']) || 0 },
    ]);
  }
}
