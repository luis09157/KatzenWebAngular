import { Component, OnInit, ViewChild, OnDestroy, HostListener } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatDialog } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { Movimiento, Producto } from '../../shared/inventario.models';
import { EntradaDialogComponent } from './entrada-dialog.component';
import { SalidaDialogComponent } from './salida-dialog.component';
import { AjusteDialogComponent } from './ajuste-dialog.component';
import { LoggerService } from '../../core/logger.service';
import { exportToCsv } from '../../core/utils/csv-export.util';
import { MovimientoDetalleDialogComponent } from './movimiento-detalle-dialog.component';
import { ADMIN_DIALOG_DETAIL, ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { staffRoleIsVeterinarioOperativo } from '../../core/config/staff-role.config';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { AngularFireAuth } from '@angular/fire/compat/auth';
import {
  cantidadConUnidad,
  mapaNombresStaff,
  motivoMovimientoTexto,
  nombreResponsable,
  stockAntesDespuesTexto,
} from '../inventario-textos.util';
import { parseLocalDate } from '../../core/utils/periodo-filtro.util';
import { AvisosService } from '../../core/avisos/avisos.service';

@Component({
  selector: 'app-movimientos',
  templateUrl: './movimientos.component.html',
  styleUrls: ['./movimientos.component.css'],
})
export class MovimientosComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  readonly pageSize = 50;
  displayedColumns: string[] = ['fecha', 'producto', 'cantidad', 'motivo', 'usuario', 'acciones'];
  /** Celular: 3 columnas (fecha, motivo y quién van dentro de la fila). */
  readonly columnasMovil = ['producto', 'cantidad', 'acciones'];
  esAngosto = typeof window !== 'undefined' && window.innerWidth < 700;

  get columnas(): string[] {
    return this.esAngosto ? this.columnasMovil : this.displayedColumns;
  }

  @HostListener('window:resize')
  onResize(): void {
    this.esAngosto = window.innerWidth < 700;
  }

  /** uid → nombre del staff (para no mostrar códigos). */
  private nombresStaff = new Map<string, string>();

  dataSource: MatTableDataSource<Movimiento>;
  movimientos: Movimiento[] = [];
  productos: Map<string, Producto> = new Map();
  loading = true;
  menuContext: Movimiento | null = null;
  /** Supervisor ligero (admin/doctor) — spec 007 */
  puedeAjustar = false;

  // Filtros
  filtroTexto = '';
  filtroTipo = 'todos';
  filtroFechaInicio: Date | null = null;
  filtroFechaFin: Date | null = null;

  tiposMovimiento = [
    { valor: 'todos', etiqueta: 'Todos' },
    { valor: 'entrada', etiqueta: 'Lo que entró' },
    { valor: 'salida', etiqueta: 'Lo que salió' },
    { valor: 'merma', etiqueta: 'Mermas' },
    { valor: 'ajuste', etiqueta: 'Correcciones de conteo' },
  ];

  /** Aparecen cuando termina de cargar: se conectan en ese momento. */
  @ViewChild(MatPaginator) set paginator(p: MatPaginator | undefined) {
    if (p) this.dataSource.paginator = p;
  }
  @ViewChild(MatSort) set sort(s: MatSort | undefined) {
    if (s) this.dataSource.sort = s;
  }

  constructor(
    private avisos: AvisosService,
    private inventarioService: InventarioService,
    private dialog: MatDialog,
    private logger: LoggerService,
    private authProfile: AuthProfileService,
    private router: Router,
    private route: ActivatedRoute,
    private db: AngularFireDatabase,
    private afAuth: AngularFireAuth
  ) {
    this.dataSource = new MatTableDataSource<Movimiento>([]);
  }

  ngOnInit(): void {
    void this.cargarPermisoAjuste();
    this.cargarNombresStaff();
    // Desde Informes: ?tipo=salida · ?desde=2026-12-01 · ?hasta=2026-12-31
    const params = this.route.snapshot.queryParamMap;
    this.filtroTipo = this.tiposMovimiento.find((t) => t.valor === params.get('tipo'))?.valor || 'todos';
    this.filtroFechaInicio = parseLocalDate(params.get('desde') || '');
    this.filtroFechaFin = parseLocalDate(params.get('hasta') || '');
    this.cargarDatos();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private async cargarPermisoAjuste(): Promise<void> {
    try {
      const role = await this.authProfile.getEffectiveStaffRole();
      this.puedeAjustar = staffRoleIsVeterinarioOperativo(role);
    } catch {
      this.puedeAjustar = false;
    }
  }

  /**
   * uid → nombre. Datos reales: el registro de staff puede estar bajo su push-id con
   * `authUid`, y se incluyen los inactivos (alguien que ya no está pudo mover stock).
   */
  private cargarNombresStaff(): void {
    this.db
      .object<Record<string, { nombre?: string; correo?: string; authUid?: string; id?: string }>>('Katzen/Usuarios')
      .valueChanges()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (usuarios) => {
          this.nombresStaff = mapaNombresStaff(usuarios);
          void this.agregarUsuarioActual();
        },
        error: () => void this.agregarUsuarioActual(),
      });
  }

  /** El dueño (super admin) no siempre está en Usuarios: se muestra «Tú». */
  private async agregarUsuarioActual(): Promise<void> {
    try {
      const user = await this.afAuth.currentUser;
      if (user?.uid && !this.nombresStaff.has(user.uid)) {
        const m = new Map(this.nombresStaff);
        m.set(user.uid, 'Tú');
        this.nombresStaff = m;
      }
    } catch {
      /* sin sesión: se queda «Otro usuario» */
    }
  }

  getResponsable(m: Movimiento): string {
    return nombreResponsable(m.usuario_responsable_id, this.nombresStaff);
  }

  getMotivo(m: Movimiento): string {
    return motivoMovimientoTexto(m.motivo);
  }

  /** «−2 unidades» / «+10 cajas» (ajuste muestra el stock final). */
  getCantidadTexto(m: Movimiento): string {
    const unidad = this.getProductoUnidad(m.producto_id);
    if (m.tipo === 'ajuste') return `Quedó en ${cantidadConUnidad(m.cantidad_nueva ?? m.cantidad, unidad)}`;
    const signo = m.tipo === 'entrada' ? '+' : '−';
    return `${signo}${cantidadConUnidad(m.cantidad, unidad)}`;
  }

  getStockTexto(m: Movimiento): string {
    return stockAntesDespuesTexto(m.cantidad_anterior, m.cantidad_nueva);
  }

  cargarDatos(): void {
    this.loading = true;
    this.inventarioService
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (productos) => {
          this.productos.clear();
          productos.forEach((p) => {
            if (p.id) this.productos.set(p.id, p);
          });
          this.inventarioService
            .getTodosLosMovimientos()
            .pipe(takeUntil(this.destroy$))
            .subscribe({
              next: (movimientos) => {
                this.movimientos = movimientos;
                this.aplicarFiltros();
                this.loading = false;
              },
              error: (error) => {
                this.logger.error('Error al cargar movimientos:', error);
                this.loading = false;
              },
            });
        },
        error: (error) => {
          this.logger.error('Error al cargar productos:', error);
          this.loading = false;
        },
      });
  }

  aplicarFiltros(): void {
    let movimientosFiltrados = [...this.movimientos];

    // Filtro por texto
    if (this.filtroTexto) {
      const texto = this.filtroTexto.toLowerCase();
      movimientosFiltrados = movimientosFiltrados.filter((m) => {
        const producto = this.productos.get(m.producto_id);
        return (
          String(producto?.nombre || '')
            .toLowerCase()
            .includes(texto) ||
          String(producto?.codigo_barras || '')
            .toLowerCase()
            .includes(texto) ||
          String(m.motivo || '')
            .toLowerCase()
            .includes(texto) ||
          this.getMotivo(m).toLowerCase().includes(texto) ||
          this.getResponsable(m).toLowerCase().includes(texto)
        );
      });
    }

    // Filtro por tipo
    if (this.filtroTipo !== 'todos') {
      movimientosFiltrados = movimientosFiltrados.filter((m) => m.tipo === this.filtroTipo);
    }

    // Filtro por fecha inicio
    if (this.filtroFechaInicio) {
      const fechaInicio = new Date(this.filtroFechaInicio);
      fechaInicio.setHours(0, 0, 0, 0);
      movimientosFiltrados = movimientosFiltrados.filter((m) => {
        const fechaMov = new Date(m.created_at);
        return fechaMov >= fechaInicio;
      });
    }

    // Filtro por fecha fin
    if (this.filtroFechaFin) {
      const fechaFin = new Date(this.filtroFechaFin);
      fechaFin.setHours(23, 59, 59, 999);
      movimientosFiltrados = movimientosFiltrados.filter((m) => {
        const fechaMov = new Date(m.created_at);
        return fechaMov <= fechaFin;
      });
    }

    this.dataSource.data = movimientosFiltrados;
  }

  limpiarFiltros(): void {
    this.filtroTexto = '';
    this.filtroTipo = 'todos';
    this.filtroFechaInicio = null;
    this.filtroFechaFin = null;
    this.aplicarFiltros();
  }

  getProductoNombre(productoId: string): string {
    return this.productos.get(productoId)?.nombre || 'Producto Desconocido';
  }

  getProductoPresentacion(productoId: string): string {
    return this.productos.get(productoId)?.presentacion || '';
  }

  getProductoUnidad(productoId: string): string {
    return this.productos.get(productoId)?.unidad_medida || '';
  }

  getTipoColor(tipo: string): string {
    const colores: { [key: string]: string } = {
      entrada: '#4caf50',
      salida: '#f44336',
      merma: '#e65100',
      ajuste: '#ff9800',
    };
    return colores[tipo] || '#757575';
  }

  getTipoIcono(tipo: string): string {
    const iconos: { [key: string]: string } = {
      entrada: 'arrow_downward',
      salida: 'arrow_upward',
      merma: 'report',
      ajuste: 'tune',
    };
    return iconos[tipo] || 'help';
  }

  getTipoTexto(tipo: string): string {
    const textos: { [key: string]: string } = {
      entrada: 'Entró',
      salida: 'Salió',
      merma: 'Merma',
      ajuste: 'Corrección',
    };
    return textos[tipo] || tipo;
  }

  formatearFecha(fecha: string): string {
    const date = new Date(fecha);
    return date.toLocaleString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  registrarEntrada(): void {
    const dialogRef = this.dialog.open(EntradaDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      disableClose: false,
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result) this.cargarDatos();
      });
  }

  registrarSalida(): void {
    const dialogRef = this.dialog.open(SalidaDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      disableClose: false,
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result) this.cargarDatos();
      });
  }

  registrarAjuste(): void {
    const dialogRef = this.dialog.open(AjusteDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      disableClose: false,
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result) this.cargarDatos();
      });
  }

  exportarExcel(): void {
    const rows = this.dataSource.data;
    if (!rows.length) {
      this.avisos.aviso('Sin datos', 'No hay movimientos para exportar.');
      return;
    }
    exportToCsv(`movimientos_${Date.now()}`, rows, [
      { header: 'Fecha', value: (row) => this.formatearFecha(row.created_at) },
      { header: 'Producto', value: (row) => this.getProductoNombre(row.producto_id) },
      { header: 'Tipo', value: (row) => row.tipo },
      { header: 'Cantidad', value: (row) => row.cantidad },
      { header: 'Stock anterior', value: (row) => row.cantidad_anterior },
      { header: 'Stock nuevo', value: (row) => row.cantidad_nueva },
      { header: 'Motivo', value: (row) => this.getMotivo(row) },
      { header: 'Usuario', value: (row) => this.getResponsable(row) },
    ]);
  }

  verDetalle(movimiento: Movimiento): void {
    this.dialog.open(MovimientoDetalleDialogComponent, {
      ...ADMIN_DIALOG_DETAIL,
      data: {
        movimiento,
        producto: this.productos.get(movimiento.producto_id),
      },
    });
  }

  verTicket(visitaId: string): void {
    void this.router.navigate(['/admin/visitas'], { queryParams: { ticket: visitaId } });
  }
}
