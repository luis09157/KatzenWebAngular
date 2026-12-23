import { Component, OnDestroy, OnInit, ViewChild, AfterViewInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';
import KatzenSwal, { KATZEN_SWAL_DANGER } from '../core/ui/katzen-swal';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_POS } from '../core/config/admin-ui.config';
import { ErrorMessagesService } from '../core/error-messages.service';
import { LoadingService, LOADING_MESSAGES } from '../core/loading.service';
import { LoggerService } from '../core/logger.service';
import { BaniosService } from '../banios/banios.service';
import { CitasService } from '../citas/citas.service';
import { ClientesService } from '../clientes/clientes.service';
import { HistorialesService } from '../historiales/historiales.service';
import { PacientesService } from '../pacientes/pacientes.service';
import { PensionService } from '../pension/pension.service';
import { VacunasService } from '../vacunas/vacunas.service';
import { Visita, VISITA_ESTADO_LABELS } from './visitas.models';
import { VisitasService } from './visitas.service';
import { calcularVisitaKpis, hoyLocalIsoDate } from './visitas.util';
import { VisitaDialogComponent } from './visita-dialog.component';
import { PorCobrarItem } from './por-cobrar-hoy.models';
import { buildPorCobrarHoy, totalPorCobrarHoy } from './por-cobrar-hoy.util';
import { promptMontoVisita } from './visita-atalho.util';
import { esVisitaMostrador } from './visita-mostrador.util';
import { CajaService } from '../finanzas/caja.service';
import { CajaCorte, CajaEfectivo, CajaMovimiento } from '../finanzas/caja.models';
import { EfectivoDialogComponent } from '../finanzas/efectivo-dialog.component';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { CajaCorteDialogComponent } from '../finanzas/caja-corte-dialog.component';
import { cortesDelDia, movimientosPendientesDeCorte } from '../finanzas/caja-corte.util';
import { textoCoincide } from '../core/utils/text-search.util';

export type PosHomeSeccion = 'caja' | 'tickets';
export type PosListaTickets = 'abiertos' | 'hoy';

export type VisitasFiltroRapido = 'todas' | 'hoy' | 'abiertas' | 'deudas' | 'por_cobrar';

@Component({
  selector: 'app-visitas',
  templateUrl: './visitas.component.html',
  styleUrls: ['./visitas.component.scss'],
})
export class VisitasComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  readonly pageSize = 50;

  displayedColumns = ['fecha', 'cliente', 'totales', 'estado', 'acciones'];
  dataSource = new MatTableDataSource<Visita>([]);
  loading = true;
  filtroRapido: VisitasFiltroRapido = 'todas';
  private allRows: Visita[] = [];
  private textoFiltro = '';

  visitasHoy = 0;
  ventasHoyMonto = 0;
  abiertas = 0;
  parciales = 0;
  conSaldoCount = 0;
  saldoPorCobrar = 0;
  cerradasHoy = 0;
  porCobrarItems: PorCobrarItem[] = [];
  porCobrarTotal = 0;
  porCobrarColumns = ['tipo', 'cliente', 'descripcion', 'monto', 'acciones'];
  menuContext: Visita | null = null;
  homeSeccion: PosHomeSeccion = 'caja';
  listaTickets: PosListaTickets = 'abiertos';
  mostrarHistorial = false;

  readonly estadoLabels = VISITA_ESTADO_LABELS;
  private clientesMap: Record<string, string> = {};
  private pacientesClienteMap: Record<string, { cliente_id: string; nombre?: string }> = {};

  constructor(
    private visitasService: VisitasService,
    private baniosService: BaniosService,
    private citasService: CitasService,
    private pensionService: PensionService,
    private vacunasService: VacunasService,
    private historialesService: HistorialesService,
    private clientesService: ClientesService,
    private pacientesService: PacientesService,
    private dialog: MatDialog,
    private errorMessages: ErrorMessagesService,
    private loadingService: LoadingService,
    private logger: LoggerService,
    private route: ActivatedRoute,
    private router: Router,
    private cajaService: CajaService,
    private authProfile: AuthProfileService
  ) {}

  /** Corte de caja en Cobrar (2026-10-26): estado del día y botón para todos los que cobran. */
  private movimientosCaja: CajaMovimiento[] = [];
  private cortesCaja: CajaCorte[] = [];
  private efectivoCaja: CajaEfectivo[] = [];
  /** Spec 147 — «Sacar efectivo» solo para quien autoriza la caja. */
  autorizaCaja = false;
  corteEstado: { texto: string; tono: 'pendiente' | 'hecho' | 'neutro' } = {
    texto: 'Cuenta el efectivo',
    tono: 'neutro',
  };

  private actualizarEstadoCorte(): void {
    const hoy = this.cajaService.hoyLocalIsoDate();
    const cortes = cortesDelDia(this.cortesCaja, hoy);
    const pendientes = [
      ...movimientosPendientesDeCorte(this.movimientosCaja, this.cortesCaja, hoy),
      ...movimientosPendientesDeCorte(this.efectivoCaja, this.cortesCaja, hoy),
    ];
    if (cortes.length && pendientes.length) {
      this.corteEstado = { texto: 'Entró dinero después del corte', tono: 'pendiente' };
    } else if (cortes.length) {
      const ultimo = cortes[cortes.length - 1];
      const d = new Date(ultimo.createdAt);
      const hora = Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
      this.corteEstado = { texto: hora ? `Hecho hoy a las ${hora}` : 'Hecho hoy', tono: 'hecho' };
    } else if (pendientes.length) {
      this.corteEstado = { texto: 'Pendiente de hoy', tono: 'pendiente' };
    } else {
      this.corteEstado = { texto: 'Sin cobros hoy', tono: 'neutro' };
    }
  }

  private escucharCaja(): void {
    combineLatest([
      this.cajaService.getMovimientos(),
      this.cajaService.getCortes(),
      this.cajaService.getEfectivoDelDia(this.cajaService.hoyLocalIsoDate()),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ([movs, cortes, efectivo]) => {
          this.efectivoCaja = efectivo;
          this.movimientosCaja = movs || [];
          this.cortesCaja = cortes || [];
          this.actualizarEstadoCorte();
        },
        error: () => {
          this.corteEstado = { texto: 'Cuenta el efectivo', tono: 'neutro' };
        },
      });
  }

  abrirEfectivo(): void {
    this.dialog.open(EfectivoDialogComponent, { ...ADMIN_DIALOG_CONFIG, width: '520px' });
  }

  abrirCorteCaja(): void {
    this.dialog.open(CajaCorteDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      width: '520px',
      data: { fecha: this.cajaService.hoyLocalIsoDate(), movimientos: this.movimientosCaja },
    });
  }

  get ticketsCompactos(): Visita[] {
    const hoy = hoyLocalIsoDate();
    if (this.listaTickets === 'hoy') {
      return this.allRows.filter((v) => v.fecha === hoy && v.estado !== 'cancelada');
    }
    return this.allRows.filter((v) => v.estado === 'abierta' || v.estado === 'parcial');
  }

  ngOnInit(): void {
    this.escucharCaja();
    void this.authProfile.puedeAutorizarCaja().then((si) => (this.autorizaCaja = si));
    this.dataSource.filterPredicate = (row, filter) => {
      const q = filter.trim();
      if (!q) return true;
      return textoCoincide([row.cliente, row.paciente, row.fecha, row.estado].map((v) => String(v || '')).join(' '), q);
    };
    this.cargar();
    this.cargarPorCobrarHoy();
    this.route.queryParams.pipe(takeUntil(this.destroy$)).subscribe(async (params) => {
      const ticketId = String(params['ticket'] || '').trim();
      if (!ticketId) return;
      const visita = await this.visitasService.getVisita(ticketId);
      if (visita) this.editar(visita);
    });
  }

  ngAfterViewInit(): void {
    this.dataSource.paginator = this.paginator;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  cargar(): void {
    this.loading = true;
    this.visitasService
      .getVisitas()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (rows) => {
          this.allRows = rows || [];
          const kpis = calcularVisitaKpis(this.allRows, hoyLocalIsoDate());
          this.visitasHoy = kpis.visitasHoy;
          this.abiertas = kpis.abiertas;
          this.parciales = kpis.parciales;
          this.conSaldoCount = this.allRows.filter(
            (v) => (Number(v.saldo) || 0) > 0 && v.estado !== 'cancelada'
          ).length;
          this.saldoPorCobrar = kpis.saldoPorCobrar;
          this.cerradasHoy = kpis.cerradasHoy;
          const hoy = hoyLocalIsoDate();
          this.ventasHoyMonto = this.allRows
            .filter((v) => v.fecha === hoy && v.estado !== 'cancelada')
            .reduce((s, v) => s + (Number(v.pagado) || 0), 0);
          this.applyFilters();
          this.loading = false;
          setTimeout(() => {
            if (this.paginator) this.dataSource.paginator = this.paginator;
          }, 0);
        },
        error: (error) => {
          this.logger.error('Error al cargar visitas:', error);
          this.loading = false;
          KatzenSwal.fire('Error', this.errorMessages.getUserMessage(error, 'cargar visitas'), 'error');
        },
      });
  }

  setFiltroRapido(f: VisitasFiltroRapido): void {
    this.filtroRapido = this.filtroRapido === f && f !== 'todas' ? 'todas' : f;
    this.applyFilters();
  }

  applyFilters(): void {
    const hoy = hoyLocalIsoDate();
    let base = this.allRows;
    switch (this.filtroRapido) {
      case 'hoy':
        base = base.filter((v) => v.fecha === hoy);
        break;
      case 'abiertas':
        base = base.filter((v) => v.estado === 'abierta' || v.estado === 'parcial');
        break;
      case 'deudas':
        base = base.filter((v) => (Number(v.saldo) || 0) > 0);
        break;
      case 'por_cobrar':
        base = base.filter(
          (v) => v.fecha === hoy && (Number(v.saldo) || 0) > 0 && v.estado !== 'cancelada' && v.estado !== 'cerrada'
        );
        break;
      default:
        break;
    }
    this.dataSource.data = base;
    this.dataSource.filter = this.textoFiltro;
  }

  applyFilter(event: Event): void {
    this.textoFiltro = (event.target as HTMLInputElement).value.trim().toLowerCase();
    this.dataSource.filter = this.textoFiltro;
  }

  formatMoney(n: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
  }

  estadoClass(estado: string): string {
    switch (estado) {
      case 'cerrada':
        return 'activo';
      case 'parcial':
        return 'warning';
      case 'cancelada':
        return 'inactivo';
      default:
        return 'pendiente';
    }
  }

  private cargarPorCobrarHoy(): void {
    combineLatest([
      this.visitasService.getVisitas(),
      this.baniosService.getBanios(),
      this.citasService.getCitas(),
      this.pensionService.getEstancias(),
      this.vacunasService.getVacunas(),
      this.historialesService.getHistoriales(),
      this.clientesService.getClientes(),
      this.pacientesService.getPacientes(),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ([visitas, banios, citas, pensiones, vacunas, historiales, clientes, pacientes]) => {
          this.clientesMap = {};
          (clientes || []).forEach((c: any) => {
            if (c?.id) this.clientesMap[c.id] = c.nombre || c.nombre_completo || '';
          });
          this.pacientesClienteMap = {};
          (pacientes || []).forEach((p: any) => {
            if (!p?.id) return;
            const cid = p.cliente_id || p.idCliente || '';
            this.pacientesClienteMap[p.id] = {
              cliente_id: cid,
              nombre: p.nombre,
            };
          });
          const hoy = hoyLocalIsoDate();
          this.porCobrarItems = buildPorCobrarHoy({
            hoy,
            visitas: visitas || [],
            banios: banios || [],
            citas: citas || [],
            pensiones: pensiones || [],
            vacunas: vacunas || [],
            historiales: historiales || [],
            clientesMap: this.clientesMap,
            pacientesClienteMap: this.pacientesClienteMap,
          });
          this.porCobrarTotal = totalPorCobrarHoy(this.porCobrarItems);
        },
        error: (err) => this.logger.error('Por cobrar hoy:', err),
      });
  }

  tipoPorCobrarLabel(tipo: string): string {
    const map: Record<string, string> = {
      visita: 'Ticket',
      banio: 'Baño',
      cita: 'Cita',
      pension: 'Pensión',
      vacuna: 'Vacuna',
      historial: 'Historial',
    };
    return map[tipo] || tipo;
  }

  verNotaPorCobrar(item: PorCobrarItem, event?: Event): void {
    event?.stopPropagation();
    const nota = String(item.nota || '').trim();
    if (!nota) return;
    void KatzenSwal.fire({
      icon: 'info',
      title: 'Nota de peluquería',
      html: `<p style="text-align:left;white-space:pre-wrap">${nota.replace(/</g, '&lt;')}</p>
        <p style="text-align:left;margin-top:12px;color:#4b5563">Si aplica, ofrece medicamento o producto al dueño y agrégalo al ticket.</p>`,
      confirmButtonText: 'Entendido',
    });
  }

  async accionPorCobrar(item: PorCobrarItem): Promise<void> {
    if (item.accion === 'abrir_ticket' && item.visitaId) {
      const visita = await this.visitasService.getVisita(item.visitaId);
      if (visita) {
        this.editar(visita);
      }
      return;
    }
    let monto = item.monto;
    if (!(monto > 0)) {
      monto = (await promptMontoVisita('Monto del servicio', `¿Cuánto se cobrará por ${item.descripcion}?`, 0)) ?? 0;
      if (!(monto > 0)) return;
    }
    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      const cat =
        item.tipo === 'banio'
          ? 'banio'
          : item.tipo === 'pension'
            ? 'pension'
            : item.tipo === 'vacuna'
              ? 'vacuna'
              : item.tipo === 'historial'
                ? 'consulta'
                : 'consulta';
      const opts: Parameters<VisitasService['agregarServicioAVisita']>[0] = {
        cliente_id: item.cliente_id,
        cliente: item.cliente,
        paciente_id: item.paciente_id,
        paciente: item.paciente,
        descripcion: item.descripcion,
        monto,
        categoria: cat as any,
        fecha: item.fecha,
      };
      if (item.tipo === 'banio') opts.banioId = item.id;
      if (item.tipo === 'cita') opts.citaId = item.id;
      if (item.tipo === 'pension') opts.pensionId = item.id;
      if (item.tipo === 'vacuna') opts.vacunaId = item.id;
      if (item.tipo === 'historial') opts.historialId = item.id;

      const { visitaId } = await this.visitasService.agregarServicioAVisita(opts);
      const visita = await this.visitasService.getVisita(visitaId);
      this.dialog.open(VisitaDialogComponent, {
        ...ADMIN_DIALOG_POS,
        data: { visita: visita || undefined, cliente_id: item.cliente_id, cliente: item.cliente },
      });
      const nota = String(item.nota || '').trim();
      if (item.tipo === 'banio' && nota) {
        await KatzenSwal.fire({
          icon: 'info',
          title: 'Baño en el ticket · hay nota',
          html: `<p style="text-align:left;white-space:pre-wrap">${nota.replace(/</g, '&lt;')}</p>
            <p style="text-align:left;margin-top:12px">El monto del baño ya está en el ticket (<strong>${this.formatMoney(monto)}</strong>). Revisa si debes agregar medicamento u otro producto.</p>`,
          confirmButtonText: 'Abrí el ticket',
        });
      } else {
        KatzenSwal.fire({ icon: 'success', title: 'Agregado al ticket', timer: 1400, showConfirmButton: false });
      }
      this.cargar();
      this.cargarPorCobrarHoy();
    } catch (error) {
      KatzenSwal.fire('Error', this.errorMessages.getUserMessage(error, 'agregar a visita'), 'error');
    } finally {
      this.loadingService.hide();
    }
  }

  esMostrador(row: Visita): boolean {
    return esVisitaMostrador(row);
  }

  nombreTicket(row: Visita): string {
    if (esVisitaMostrador(row)) return 'Mostrador';
    return row.cliente || 'Sin cliente';
  }

  irACaja(): void {
    this.homeSeccion = 'caja';
    this.listaTickets = 'abiertos';
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  verTicketsHoy(): void {
    this.homeSeccion = 'tickets';
    this.listaTickets = 'hoy';
    this.filtroRapido = 'hoy';
    this.applyFilters();
    setTimeout(() => {
      document.getElementById('pos-tickets')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  }

  verTicketsAbiertos(): void {
    this.homeSeccion = 'tickets';
    this.listaTickets = 'abiertos';
  }

  irAProductos(): void {
    void this.router.navigate(['/admin/inventario/productos']);
  }

  nueva(): void {
    const ref = this.dialog.open(VisitaDialogComponent, {
      ...ADMIN_DIALOG_POS,
      data: { ventaMostrador: true },
    });
    ref
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((r) => {
        if (r) this.cargar();
      });
  }

  nuevaMostrador(): void {
    const ref = this.dialog.open(VisitaDialogComponent, {
      ...ADMIN_DIALOG_POS,
      data: { ventaMostrador: true },
    });
    ref
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((r) => {
        if (r) this.cargar();
      });
  }

  editar(row: Visita): void {
    const ref = this.dialog.open(VisitaDialogComponent, {
      ...ADMIN_DIALOG_POS,
      data: { visita: row },
    });
    ref
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((r) => {
        if (r) this.cargar();
      });
  }

  async borrar(row: Visita): Promise<void> {
    if (!row.id) return;
    // 2026-10-26: un ticket con cobros dejaba el dinero en caja aunque se borrara; el corte no cuadraba.
    if ((Number(row.pagado) || 0) > 0.009) {
      await KatzenSwal.fire({
        icon: 'info',
        title: 'Este ticket ya tiene cobros',
        html:
          `Se cobraron <strong>$${(Number(row.pagado) || 0).toFixed(2)}</strong>. ` +
          'Para que el corte cuadre, ábrelo y usa <strong>Devolver</strong> en cada línea (registra la salida de dinero). ' +
          'Cuando ya no tenga cobros, lo puedes borrar.',
        confirmButtonText: 'Entendido',
      });
      return;
    }
    const conf = await KatzenSwal.fire({
      icon: 'warning',
      title: '¿Borrar visita?',
      text: 'Se cancela el ticket. No tiene cobros registrados.',
      showCancelButton: true,
      confirmButtonColor: KATZEN_SWAL_DANGER,
      confirmButtonText: 'Borrar',
      cancelButtonText: 'Cancelar',
    });
    if (!conf.isConfirmed) return;
    this.loadingService.show(LOADING_MESSAGES.deleting);
    try {
      await this.visitasService.bajaLogicaVisita(row.id);
      KatzenSwal.fire({ icon: 'success', title: 'Visita borrada', timer: 1400, showConfirmButton: false });
    } catch (error) {
      KatzenSwal.fire('Error', this.errorMessages.getUserMessage(error, 'borrar visita'), 'error');
    } finally {
      this.loadingService.hide();
    }
  }
}
