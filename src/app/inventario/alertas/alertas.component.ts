import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AvisosService } from '../../core/avisos/avisos.service';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { LoggerService } from '../../core/logger.service';
import { Producto } from '../../shared/inventario.models';
import { EtiquetaExistencia, caducidadCorta, etiquetaExistencia, textoListaPorPedir } from '../almacen/almacen.util';
import { VistaPorAtender, productosPorAtender, textoCaducidad, yaCaduco } from '../inventario-resumen.util';
import { textoExistencia } from '../inventario-unidades.util';
import { InventarioService } from '../inventario.service';
import { SalidaDialogComponent } from '../movimientos/salida-dialog.component';
import { OrdenDialogComponent } from '../ordenes/orden-dialog.component';
import { ProductoDialogComponent } from '../productos/producto-dialog.component';
import { ServiciosEnInventarioDialogComponent } from '../servicios-en-inventario/servicios-en-inventario-dialog.component';
import { ServiciosEnInventarioService } from '../servicios-en-inventario.service';

/** Spec 151 — «Por atender»: sale de los productos de hoy, no de avisos guardados que había que «resolver». */
@Component({
  selector: 'app-alertas',
  templateUrl: './alertas.component.html',
  styleUrls: ['../almacen/almacen.scss', '../dashboard-inventario/inventario-panel.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class AlertasComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  loading = true;
  ver: VistaPorAtender = 'pedir';
  /** Servicios guardados como producto, marcados para mover (spec 100). */
  servicios = 0;
  listas: Record<VistaPorAtender, Producto[]> = { pedir: [], caduca: [], precio: [] };
  readonly vistas: ReadonlyArray<{ valor: VistaPorAtender; etiqueta: string; vacio: string }> = [
    { valor: 'pedir', etiqueta: 'Por pedir', vacio: 'Nada por pedir: todo está arriba de su mínimo.' },
    { valor: 'caduca', etiqueta: 'Caduca pronto', vacio: 'Nada por caducar.' },
    { valor: 'precio', etiqueta: 'Sin precio', vacio: 'Todos los productos tienen precio.' },
  ];

  constructor(
    private avisos: AvisosService,
    private inventario: InventarioService,
    private dialog: MatDialog,
    private route: ActivatedRoute,
    private router: Router,
    private serviciosEnInventario: ServiciosEnInventarioService,
    private logger: LoggerService
  ) {}

  get visibles(): Producto[] {
    return this.listas[this.ver];
  }

  get textoVacio(): string {
    return this.vistas.find((v) => v.valor === this.ver)?.vacio || '';
  }

  get enlaceWhatsApp(): string {
    return `https://wa.me/?text=${encodeURIComponent(textoListaPorPedir(this.listas.pedir))}`;
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.ver = this.vistas.find((v) => v.valor === params.get('ver'))?.valor || 'pedir';
    });
    this.inventario
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (productos) => {
          this.listas = {
            pedir: productosPorAtender(productos, 'pedir'),
            caduca: productosPorAtender(productos, 'caduca'),
            precio: productosPorAtender(productos, 'precio'),
          };
          this.loading = false;
        },
        error: (error) => {
          this.loading = false;
          void this.avisos.error(error, 'cargar el inventario');
        },
      });
    void this.contarServicios();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  cambiar(ver: VistaPorAtender): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ver }, replaceUrl: true });
  }

  existencia(p: Producto): EtiquetaExistencia {
    if (this.ver === 'caduca') return { texto: textoCaducidad(p), tono: yaCaduco(p) ? 'cero' : 'pedir' };
    return etiquetaExistencia(p);
  }

  detalle(p: Producto): string {
    if (this.ver === 'pedir') return `Mínimo ${textoExistencia(p.stock_minimo, p)}`;
    const hay = `Hay ${textoExistencia(p.stock_actual, p)}`;
    return this.ver === 'caduca' ? `${hay} · ${caducidadCorta(p.fecha_caducidad)}` : hay;
  }

  accion(p: Producto): string {
    if (this.ver === 'pedir') return 'Pedir';
    if (this.ver === 'precio') return 'Poner precio';
    return yaCaduco(p) ? 'Dar de baja' : 'Ver ficha';
  }

  atender(p: Producto): void {
    if (this.ver === 'pedir') {
      this.pedir(p);
    } else if (this.ver === 'caduca' && yaCaduco(p)) {
      this.dialog.open(SalidaDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        data: {
          productoId: p.id,
          motivoDefault: 'merma',
          hideRegistrarEnCaja: true,
          titulo: 'Dar de baja lo caducado',
          subtitulo: 'Anota cuántos tiras. Se descuentan de la existencia.',
        },
      });
    } else {
      this.abrirFicha(p);
    }
  }

  abrirFicha(p: Producto): void {
    this.dialog.open(ProductoDialogComponent, { ...ADMIN_DIALOG_CONFIG, data: { producto: p, modoEdicion: true } });
  }

  trackProducto(_: number, p: Producto): string {
    return p.id || p.nombre;
  }

  revisarServicios(): void {
    this.dialog
      .open(ServiciosEnInventarioDialogComponent, { ...ADMIN_DIALOG_CONFIG, width: '720px' })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((movio) => {
        if (movio) void this.contarServicios();
      });
  }

  private async contarServicios(): Promise<void> {
    try {
      this.servicios = (await this.serviciosEnInventario.detectar()).filter((x) => x.sugeridoMover).length;
    } catch (error) {
      this.logger.error('Inventario: no se pudieron revisar los servicios', error);
      this.servicios = 0;
    }
  }

  /** Spec 031: el pedido se abre con el producto y su proveedor, si lo tiene. */
  private pedir(p: Producto): void {
    this.dialog.open(OrdenDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      disableClose: true,
      data: {
        productoId: p.id,
        proveedorId: p.proveedor_principal_id || undefined,
        cantidad: Math.max(1, Number(p.stock_minimo) || 1),
      },
    });
  }
}
