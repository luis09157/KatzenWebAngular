import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ActivatedRoute } from '@angular/router';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatDialog } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { Producto } from '../../shared/inventario.models';
import { ProductoDialogComponent } from './producto-dialog.component';
import { etiquetaCategoriaProducto, generarQrDataUrl, imprimirEtiquetaProducto } from './producto-identificacion.util';

import {
  FiltroCatalogo,
  categoriasDelCatalogo,
  caducaPronto,
  coincideCatalogo,
  esPorPedir,
  faltaPrecio,
} from '../inventario-catalogo-filtro.util';
import { OrdenDialogComponent } from '../ordenes/orden-dialog.component';
import { ProductoMovimientosDialogComponent } from './producto-movimientos-dialog.component';
import { ImportarInventarioDialogComponent } from '../importar/importar-inventario-dialog.component';
import Swal from '../../core/ui/katzen-swal';
import { LoggerService } from '../../core/logger.service';
import { ADMIN_DIALOG_CONFIG, ADMIN_DIALOG_FORM, ADMIN_DIALOG_FICHA } from '../../core/config/admin-ui.config';
import { formatMoneyMx } from '../../core/utils/periodo-filtro.util';
import { exportToCsv } from '../../core/utils/csv-export.util';
import { desglosarPrecioIvaIncluido } from '../../core/utils/precio-margen.util';
import { AvisosService } from '../../core/avisos/avisos.service';
import { EtiquetaExistencia, etiquetaExistencia } from '../almacen/almacen.util';
import { AspectoCategoria, aspectoCategoria } from '../categoria-aspecto.util';

@Component({
  selector: 'app-productos',
  templateUrl: './productos.component.html',
  styleUrls: ['../almacen/almacen.scss', './productos.component.css'],
})
export class ProductosComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private paginador?: MatPaginator;
  private orden?: MatSort;
  /** Solo existen en la vista de lista: se conectan cuando aparecen. */
  @ViewChild(MatPaginator) set paginator(p: MatPaginator | undefined) {
    this.paginador = p;
    if (p && this.dataSource) this.dataSource.paginator = p;
  }
  @ViewChild(MatSort) set sort(s: MatSort | undefined) {
    this.orden = s;
    if (s && this.dataSource) this.dataSource.sort = s;
  }
  readonly pageSize = 50;

  readonly displayedColumns = [
    'nombre',
    'categoria',
    'stock_actual',
    'precio_compra',
    'precio_venta',
    'ganancia',
    'acciones',
  ];

  dataSource!: MatTableDataSource<Producto>;
  productos: Producto[] = [];
  loading = true;
  filtroProveedorId = '';
  menuContext: Producto | null = null;
  /** Spec 045/046 — catálogo tipo POS. */
  vistaCatalogo: 'lista' | 'cuadricula' = 'cuadricula';
  private detalleGuardUntil = 0;
  private ignoreTrailingClickTimer: ReturnType<typeof setTimeout> | null = null;

  get productosFiltrados(): Producto[] {
    if (!this.dataSource) return this.productos;
    return this.dataSource.filteredData;
  }

  /** Fase 2: búsqueda + categoría + «Por pedir» (sin cargar 529 tarjetas de golpe). */
  filtro: FiltroCatalogo = { texto: '', categoria: '', porPedir: false };
  categorias: Array<{ valor: string; etiqueta: string; total: number; aspecto: AspectoCategoria }> = [];
  readonly pasoCuadricula = 48;
  limiteCuadricula = this.pasoCuadricula;

  get productosCuadricula(): Producto[] {
    return this.productosFiltrados.slice(0, this.limiteCuadricula);
  }

  get quedanCuadricula(): number {
    return Math.max(0, this.productosFiltrados.length - this.limiteCuadricula);
  }

  get totalPorPedir(): number {
    return this.productos.filter((p) => esPorPedir(p)).length;
  }

  verMasCuadricula(): void {
    this.limiteCuadricula += this.pasoCuadricula;
  }

  get sinFiltros(): boolean {
    return !this.filtro.texto && !this.filtro.categoria && !this.filtro.porPedir && !this.filtro.solo;
  }

  verTodos(): void {
    this.filtro = { texto: '', categoria: '', porPedir: false };
    this.refiltrar();
  }

  trackProducto(_: number, p: Producto): string {
    return p.id || p.nombre;
  }

  existencia(p: Producto): EtiquetaExistencia {
    return etiquetaExistencia(p);
  }

  colorCategoria(p: Producto): string {
    return aspectoCategoria(p.categoria).color;
  }

  precioTexto(p: Producto): string {
    return Number(p.precio_venta) > 0
      ? formatMoneyMx(p.precio_venta)
      : p.visiblePos === false
        ? 'No se vende'
        : 'Sin precio';
  }

  /** «7501… · 500 mg · Zoetis», sin los datos que faltan. */
  datosProducto(p: Producto): string {
    const marca = p.marca === 'S/M' ? '' : p.marca;
    return [p.codigo_barras, p.presentacion, marca].filter(Boolean).join(' · ');
  }

  setCategoria(valor: string): void {
    this.filtro = { ...this.filtro, categoria: this.filtro.categoria === valor ? '' : valor };
    this.refiltrar();
  }

  get totalSinPrecio(): number {
    return this.productos.filter(faltaPrecio).length;
  }

  get totalCaduca(): number {
    return this.productos.filter((p) => caducaPronto(p)).length;
  }

  toggleSolo(solo: 'precio' | 'caduca'): void {
    this.filtro = { ...this.filtro, solo: this.filtro.solo === solo ? '' : solo };
    this.refiltrar();
  }

  togglePorPedir(): void {
    this.filtro = { ...this.filtro, porPedir: !this.filtro.porPedir };
    this.refiltrar();
  }

  private refiltrar(): void {
    if (!this.dataSource) return;
    this.dataSource.filterPredicate = (p: Producto) => coincideCatalogo(p, this.filtro);
    // Cambia el texto del filtro para que la tabla vuelva a evaluar.
    this.dataSource.filter = JSON.stringify(this.filtro);
    this.limiteCuadricula = this.pasoCuadricula;
    this.dataSource.paginator?.firstPage();
  }

  gananciaNeta(producto: Producto): number {
    return desglosarPrecioIvaIncluido({
      precioVenta: producto.precio_venta,
      costo: producto.precio_compra,
      aplicaIva: !!producto.iva_aplicable,
      tasaIva: producto.tasa_iva,
    }).ganancia;
  }

  constructor(
    private avisos: AvisosService,
    private inventarioService: InventarioService,
    private dialog: MatDialog,
    private route: ActivatedRoute,
    private logger: LoggerService
  ) {}

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.filtroProveedorId = params.get('proveedorId') || '';
      // Desde el inicio de Inventario: ?q=texto · ?porPedir=1 · ?categoria=vacuna
      this.filtro = {
        ...this.filtro,
        texto: params.get('q') || this.filtro.texto,
        porPedir: params.get('porPedir') === '1' || this.filtro.porPedir,
        categoria: params.get('categoria') || this.filtro.categoria,
      };
      const solo = params.get('solo');
      if (solo === 'precio' || solo === 'caduca') this.filtro.solo = solo;
      const productoId = params.get('productoId');
      this.cargarProductos(productoId);
    });
  }

  ngOnDestroy(): void {
    this.clearIgnoreTrailingClick();
    this.destroy$.next();
    this.destroy$.complete();
  }

  cargarProductos(openProductoId: string | null = null): void {
    this.loading = true;
    this.inventarioService
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (productos) => {
          let filtrados = productos;
          if (this.filtroProveedorId) {
            filtrados = productos.filter(
              (p) =>
                p.proveedor_principal_id === this.filtroProveedorId ||
                (p.proveedores_alternos || []).includes(this.filtroProveedorId)
            );
          }
          this.productos = filtrados;
          this.dataSource = new MatTableDataSource(filtrados);
          if (this.orden) this.dataSource.sort = this.orden;
          if (this.paginador) this.dataSource.paginator = this.paginador;
          this.categorias = categoriasDelCatalogo(filtrados).map((c) => ({ ...c, aspecto: aspectoCategoria(c.valor) }));
          this.refiltrar();
          this.loading = false;
          if (openProductoId) {
            const producto = filtrados.find((p) => p.id === openProductoId);
            if (producto) {
              this.editarProducto(producto);
            }
          }
        },
        error: (error) => {
          this.logger.error('Error al cargar productos:', error);
          void this.avisos.error(error, 'cargar productos', () => this.cargarProductos());
          this.loading = false;
        },
      });
  }

  aplicarFiltro(event: Event): void {
    this.filtro = { ...this.filtro, texto: (event.target as HTMLInputElement).value || '' };
    this.refiltrar();
  }

  /** Spec 133 — subir la lista de productos y lo contado (alta masiva + conteo inicial). */
  abrirImportar(): void {
    this.dialog
      .open(ImportarInventarioDialogComponent, { ...ADMIN_DIALOG_FICHA, width: '1040px' })
      .afterClosed()
      .subscribe((guardo) => {
        if (guardo) {
          this.avisos.listo('Inventario actualizado', 'Los cambios ya se ven en el catálogo.');
        }
      });
  }

  abrirDialogoNuevoProducto(): void {
    const dialogRef = this.dialog.open(ProductoDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      data: { producto: null, modoEdicion: false },
    });

    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        if (result) this.cargarProductos();
      });
  }

  /** Clic / doble clic / Enter abre el mismo diálogo de edición (stock, precios, ficha). */
  abrirDetalleProducto(producto: Producto, event?: Event): void {
    if (this.esEventoDeAccion(event) || !producto) {
      return;
    }
    const now = Date.now();
    if (now < this.detalleGuardUntil) {
      return;
    }
    this.detalleGuardUntil = now + 450;
    event?.preventDefault();
    this.editarProducto(producto);
  }

  onFilaProductoKeydown(producto: Producto, event: Event): void {
    if (this.esEventoDeAccion(event)) {
      return;
    }
    const key = (event as KeyboardEvent).key;
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      this.abrirDetalleProducto(producto, event);
    }
  }

  private esEventoDeAccion(event?: Event): boolean {
    const target = event?.target as HTMLElement | null;
    return !!target?.closest('button, a, .row-actions, .mat-mdc-menu-trigger, .producto-card__actions');
  }

  editarProducto(producto: Producto): void {
    this.armarIgnorarClicResidual();
    const dialogRef = this.dialog.open(ProductoDialogComponent, {
      ...ADMIN_DIALOG_CONFIG,
      data: { producto: producto, modoEdicion: true },
    });
    dialogRef
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((result) => {
        this.clearIgnoreTrailingClick();
        if (result) this.cargarProductos();
      });
  }

  /** El 2º clic de un doble clic cae en el backdrop y cerraría el diálogo al instante. */
  private armarIgnorarClicResidual(): void {
    document.body.classList.add('admin-dialog-ignore-trailing-click');
    if (this.ignoreTrailingClickTimer) {
      clearTimeout(this.ignoreTrailingClickTimer);
    }
    this.ignoreTrailingClickTimer = setTimeout(() => this.clearIgnoreTrailingClick(), 450);
  }

  private clearIgnoreTrailingClick(): void {
    document.body.classList.remove('admin-dialog-ignore-trailing-click');
    if (this.ignoreTrailingClickTimer) {
      clearTimeout(this.ignoreTrailingClickTimer);
      this.ignoreTrailingClickTimer = null;
    }
  }

  /** Spec 031: producto con stock bajo → OC prefilled. */
  crearOrdenCompra(producto: Producto): void {
    if (!producto?.id) return;
    const dialogRef = this.dialog.open(OrdenDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      disableClose: true,
      data: {
        productoId: producto.id,
        proveedorId: producto.proveedor_principal_id || undefined,
        cantidad: Math.max(1, Number(producto.stock_minimo) || 1),
      },
    });
    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe();
  }

  async eliminarProducto(producto: Producto): Promise<void> {
    const result = await Swal.fire({
      title: '¿Borrar este producto?',
      text: `¿Estás seguro de borrar "${producto.nombre}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Sí, borrar',
      cancelButtonText: 'Cancelar',
    });

    if (result.isConfirmed && producto.id) {
      try {
        await this.inventarioService.eliminarProducto(producto.id);
        this.avisos.listo('Borrado', 'El producto ha sido borrado');
        this.cargarProductos();
      } catch (error) {
        this.logger.error('Error al eliminar producto:', error);
        void this.avisos.error(error, 'eliminar producto');
      }
    }
  }

  exportarExcel(): void {
    if (!this.productos.length) {
      this.avisos.aviso('Sin datos', 'No hay productos para exportar.');
      return;
    }
    exportToCsv(`productos_${Date.now()}`, this.productos, [
      { header: 'Código', value: (row) => row.codigo_barras },
      { header: 'Nombre', value: (row) => row.nombre },
      { header: 'Categoría', value: (row) => row.categoria },
      { header: 'Marca', value: (row) => row.marca },
      { header: 'Stock', value: (row) => row.stock_actual },
      { header: 'Stock mínimo', value: (row) => row.stock_minimo },
      { header: 'Precio compra', value: (row) => row.precio_compra },
      { header: 'Precio venta', value: (row) => row.precio_venta },
    ]);
  }

  verHistorial(producto: Producto): void {
    this.dialog.open(ProductoMovimientosDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      data: { producto },
    });
  }

  etiquetaCategoria(categoria: string): string {
    return etiquetaCategoriaProducto(categoria);
  }

  async imprimirQr(producto: Producto): Promise<void> {
    const codigo = String(producto.codigo_barras || '').trim();
    if (codigo.length < 3) {
      this.avisos.aviso('Sin código', 'Este producto no tiene un código válido para el QR.');
      return;
    }
    try {
      const qr = await generarQrDataUrl(codigo);
      imprimirEtiquetaProducto({
        nombre: producto.nombre,
        codigo,
        presentacion: producto.presentacion,
        qrDataUrl: qr,
      });
    } catch (error) {
      this.logger.error('No se pudo generar el QR', error);
      void this.avisos.error(error, 'generar QR');
    }
  }
}
