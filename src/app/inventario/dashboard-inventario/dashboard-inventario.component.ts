import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AvisosService } from '../../core/avisos/avisos.service';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { LoggerService } from '../../core/logger.service';
import { formatMoneyMx } from '../../core/utils/periodo-filtro.util';
import { Producto } from '../../shared/inventario.models';
import {
  DineroInventario,
  dineroEnInventario,
  pedidosEnCamino,
  productosPorAtender,
  yaCaduco,
} from '../inventario-resumen.util';
import { InventarioService } from '../inventario.service';
import { SalidaDialogComponent } from '../movimientos/salida-dialog.component';
import { ProductoDialogComponent } from '../productos/producto-dialog.component';

interface Pendiente {
  id: string;
  total: number;
  tono: 'pedir' | 'normal';
  titulo: string;
  detalle: string;
  accion: string;
  abrir: () => void;
}

/** Spec 151 — inicio de administración: qué hay que hacer y cuánto dinero hay; cada renglón abre su lista. */
@Component({
  selector: 'app-dashboard-inventario',
  templateUrl: './dashboard-inventario.component.html',
  styleUrls: ['../almacen/almacen.scss', './inventario-panel.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class DashboardInventarioComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  loading = true;
  textoBusqueda = '';
  totalProductos = 0;
  dinero: DineroInventario = dineroEnInventario([]);
  pendientes: Pendiente[] = [];
  readonly dineroTexto = (n: number): string => formatMoneyMx(n, 0);

  private productos: Producto[] = [];
  private enCamino = 0;

  constructor(
    private avisos: AvisosService,
    private inventario: InventarioService,
    private router: Router,
    private dialog: MatDialog,
    private logger: LoggerService
  ) {}

  ngOnInit(): void {
    this.inventario
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (productos) => {
          this.productos = productos;
          this.totalProductos = productos.length;
          this.dinero = dineroEnInventario(productos);
          this.armarPendientes();
          this.loading = false;
        },
        error: (error) => {
          this.loading = false;
          void this.avisos.error(error, 'cargar el inventario');
        },
      });
    this.inventario
      .getOrdenesCompra()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (ordenes) => {
          this.enCamino = pedidosEnCamino(ordenes).length;
          this.armarPendientes();
        },
        error: (error) => this.logger.error('Inventario: no se pudieron leer los pedidos', error),
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  buscarProducto(): void {
    const q = this.textoBusqueda.trim();
    void this.router.navigate(['/admin/inventario/productos'], q ? { queryParams: { q } } : {});
  }

  /** La lista se actualiza sola al guardar. */
  nuevoProducto(): void {
    this.dialog.open(ProductoDialogComponent, { ...ADMIN_DIALOG_CONFIG, data: { producto: null, modoEdicion: false } });
  }

  sacarProducto(): void {
    this.dialog.open(SalidaDialogComponent, ADMIN_DIALOG_FORM);
  }

  trackPendiente(_: number, p: Pendiente): string {
    return p.id;
  }

  private armarPendientes(): void {
    const pedir = productosPorAtender(this.productos, 'pedir');
    const caduca = productosPorAtender(this.productos, 'caduca');
    const precio = productosPorAtender(this.productos, 'precio').length;
    const agotados = pedir.filter((p) => !(Number(p.stock_actual) > 0)).length;
    const caducados = caduca.filter((p) => yaCaduco(p)).length;
    const verLista = (ver: string) => () =>
      void this.router.navigate(['/admin/inventario/alertas'], { queryParams: { ver } });

    const todos: Pendiente[] = [
      {
        id: 'pedir',
        total: pedir.length,
        tono: 'pedir',
        titulo: 'Por pedir',
        detalle: agotados
          ? agotados === 1
            ? '1 ya se acabó'
            : `${agotados} ya se acabaron`
          : 'Quedan pocos de cada uno',
        accion: 'Ver y pedir',
        abrir: verLista('pedir'),
      },
      {
        id: 'caduca',
        total: caduca.length,
        tono: 'pedir',
        titulo: caduca.length === 1 ? 'Caduca pronto' : 'Caducan pronto',
        detalle: caducados
          ? caducados === 1
            ? '1 ya caducó'
            : `${caducados} ya caducaron`
          : 'Úsalos o véndelos primero',
        accion: 'Ver cuáles',
        abrir: verLista('caduca'),
      },
      {
        id: 'precio',
        total: precio,
        tono: 'pedir',
        titulo: 'Sin precio',
        detalle: 'No salen en Cobrar hasta que les pongas precio',
        accion: 'Poner precio',
        abrir: verLista('precio'),
      },
      {
        id: 'camino',
        total: this.enCamino,
        tono: 'normal',
        titulo: this.enCamino === 1 ? 'Pedido por recibir' : 'Pedidos por recibir',
        detalle: 'Cuando lleguen, márcalos como recibidos',
        accion: 'Ver pedidos',
        abrir: () => void this.router.navigate(['/admin/inventario/ordenes'], { queryParams: { ver: 'camino' } }),
      },
    ];
    this.pendientes = todos.filter((p) => p.total > 0);
  }
}
