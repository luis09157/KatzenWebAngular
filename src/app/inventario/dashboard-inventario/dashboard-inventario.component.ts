import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { EstadisticasInventario, Alerta, Producto } from '../../shared/inventario.models';
import { SalidaDialogComponent } from '../movimientos/salida-dialog.component';
import { AjusteDialogComponent } from '../movimientos/ajuste-dialog.component';
import { ErrorMessagesService } from '../../core/error-messages.service';
import { LoggerService } from '../../core/logger.service';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { staffRoleIsVeterinarioOperativo } from '../../core/config/staff-role.config';
import { ServiciosEnInventarioService } from '../servicios-en-inventario.service';
import { ProductoDialogComponent } from '../productos/producto-dialog.component';
import { etiquetaCategoriaProducto } from '../productos/producto-identificacion.util';
import { pluralizarCantidadesEnTexto } from '../inventario-textos.util';
import { ServiciosEnInventarioDialogComponent } from '../servicios-en-inventario/servicios-en-inventario-dialog.component';
import { AvisosService } from '../../core/avisos/avisos.service';
import { caducaPronto, faltaPrecio } from '../inventario-catalogo-filtro.util';
import { textoExistencia } from '../inventario-unidades.util';

@Component({
  selector: 'app-dashboard-inventario',
  templateUrl: './dashboard-inventario.component.html',
  styleUrls: ['./dashboard-inventario.component.css'],
})
export class DashboardInventarioComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  estadisticas: EstadisticasInventario | null = null;
  alertas: Alerta[] = [];
  productosBajoStock: Producto[] = [];
  productosPorCaducar: Producto[] = [];
  loading = true;
  puedeAjustar = false;
  /** Servicios guardados como producto, marcados para mover (spec 100). */
  serviciosEnInventario = 0;

  /** Máximo de alertas de ejemplo en el hub (el resto vive en /alertas). */
  private readonly alertasPreviewLimit = 3;
  private readonly stockPreviewLimit = 5;

  /** Spec 146 — se cuentan los productos, no los avisos guardados: así el número es el mismo que en la lista. */
  get alertasActivasCount(): number {
    return this.alertasStockBajoCount + this.alertasCaducarCount;
  }

  get alertasStockBajoCount(): number {
    return this.productosBajoStock.length;
  }

  get alertasCaducarCount(): number {
    return this.productosPorCaducar.length;
  }

  get alertasPreview(): Alerta[] {
    return this.alertas.slice(0, this.alertasPreviewLimit);
  }

  /** Mensajes guardados como «(0 unidad)» → «(0 unidades)». */
  mensajeAlerta(alerta: Alerta): string {
    return pluralizarCantidadesEnTexto(alerta?.mensaje);
  }

  etiquetaCategoria(categoria: string): string {
    return etiquetaCategoriaProducto(categoria);
  }

  /** Lo que más urge pedir primero: en 0, luego lo más lejos del mínimo. */
  get porPedirPreview(): Producto[] {
    return [...this.productosBajoStock]
      .sort((a, b) => {
        const fa = (Number(a.stock_actual) || 0) - (Number(a.stock_minimo) || 0);
        const fb = (Number(b.stock_actual) || 0) - (Number(b.stock_minimo) || 0);
        return (Number(a.stock_actual) || 0) - (Number(b.stock_actual) || 0) || fa - fb;
      })
      .slice(0, this.stockPreviewLimit);
  }

  /** Lo dieron de alta las veterinarias y no se puede cobrar hasta ponerle precio. */
  sinPrecio = 0;
  textoBusqueda = '';

  stockTexto(p: Producto): string {
    // Spec 139 — «500 ml · 5 frascos» si se compra por presentación.
    return textoExistencia(p.stock_actual, p);
  }

  buscarProducto(): void {
    const q = this.textoBusqueda.trim();
    this.router.navigate(['/admin/inventario/productos'], q ? { queryParams: { q } } : {});
  }

  /** Alta rápida: el mismo diálogo de Productos (5 campos y «Más datos»). */
  nuevoProducto(): void {
    this.dialog
      .open(ProductoDialogComponent, { ...ADMIN_DIALOG_CONFIG, data: { producto: null, modoEdicion: false } })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((r) => {
        if (r) void this.cargarDatos();
      });
  }

  verSolo(solo: 'precio' | 'caduca'): void {
    this.router.navigate(['/admin/inventario/productos'], { queryParams: { solo } });
  }

  verPorPedir(): void {
    this.router.navigate(['/admin/inventario/productos'], { queryParams: { porPedir: '1' } });
  }

  constructor(
    private avisos: AvisosService,
    private inventarioService: InventarioService,
    private router: Router,
    private dialog: MatDialog,
    private errorMessages: ErrorMessagesService,
    private logger: LoggerService,
    private authProfile: AuthProfileService,
    private serviciosEnInventarioService: ServiciosEnInventarioService
  ) {}

  ngOnInit(): void {
    this.logger.log('Dashboard de Inventario cargado');
    void this.cargarPermisoAjuste();
    this.cargarDatos();
    void this.contarServiciosEnInventario();
  }

  private async contarServiciosEnInventario(): Promise<void> {
    try {
      const c = await this.serviciosEnInventarioService.detectar();
      this.serviciosEnInventario = c.filter((x) => x.sugeridoMover).length;
    } catch {
      this.serviciosEnInventario = 0;
    }
  }

  abrirServiciosEnInventario(): void {
    this.dialog
      .open(ServiciosEnInventarioDialogComponent, { ...ADMIN_DIALOG_CONFIG, width: '720px' })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((r) => {
        if (r) {
          void this.contarServiciosEnInventario();
          void this.cargarDatos();
        }
      });
  }

  private async cargarPermisoAjuste(): Promise<void> {
    try {
      const role = await this.authProfile.getEffectiveStaffRole();
      this.puedeAjustar = staffRoleIsVeterinarioOperativo(role);
    } catch {
      this.puedeAjustar = false;
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  async cargarDatos(): Promise<void> {
    try {
      this.loading = true;
      this.estadisticas = await this.inventarioService.getEstadisticas();

      this.inventarioService
        .getAlertasVigentes()
        .pipe(takeUntil(this.destroy$))
        .subscribe((alertas) => {
          this.alertas = alertas;
        });

      this.inventarioService
        .getProductosBajoStock()
        .pipe(takeUntil(this.destroy$))
        .subscribe((productos) => {
          this.productosBajoStock = productos;
        });

      this.inventarioService
        .getProductos()
        .pipe(takeUntil(this.destroy$))
        .subscribe((productos) => {
          this.productosPorCaducar = productos.filter((p) => caducaPronto(p));
          this.sinPrecio = productos.filter(faltaPrecio).length;
        });

      this.loading = false;
    } catch (error) {
      this.logger.error('Error al cargar datos:', error);
      this.loading = false;
      void this.avisos.error(error, 'cargar datos');
    }
  }

  irAProductos(): void {
    this.router.navigate(['/admin/inventario/productos']);
  }

  getIconoAlerta(tipo: string): string {
    const iconos: { [key: string]: string } = {
      stock_bajo: 'inventory',
      por_caducar: 'event_busy',
      caducado: 'cancel',
      punto_reorden: 'shopping_cart',
    };
    return iconos[tipo] || 'warning';
  }

  getColorAlerta(prioridad: string): string {
    const colores: { [key: string]: string } = {
      critica: '#f44336',
      alta: '#ff9800',
      media: '#ffc107',
      baja: '#2196f3',
    };
    return colores[prioridad] || '#9e9e9e';
  }

  async resolverAlerta(alerta: Alerta): Promise<void> {
    if (!alerta.id) return;
    try {
      await this.inventarioService.resolverAlerta(alerta.id);
      this.cargarDatos();
    } catch (error) {
      this.logger.error('Error al resolver alerta:', error);
      void this.avisos.error(error, 'resolver alerta');
    }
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

  verHistorialMovimientos(): void {
    this.router.navigate(['/admin/inventario/movimientos']);
  }

  verAlertas(): void {
    this.router.navigate(['/admin/inventario/alertas']);
  }

  verReportes(): void {
    this.router.navigate(['/admin/inventario/reportes']);
  }

  verProveedores(): void {
    this.router.navigate(['/admin/inventario/proveedores']);
  }

  verOrdenes(): void {
    this.router.navigate(['/admin/inventario/ordenes']);
  }

  formatMoney(value: number | null | undefined): string {
    const n = Number(value) || 0;
    return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
  }
}
