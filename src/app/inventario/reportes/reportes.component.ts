import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AvisosService } from '../../core/avisos/avisos.service';
import { ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { exportToCsv } from '../../core/utils/csv-export.util';
import { formatLocalDate, formatMoneyMx } from '../../core/utils/periodo-filtro.util';
import { Movimiento, Producto } from '../../shared/inventario.models';
import {
  DineroInventario,
  ProductoUsado,
  dineroEnInventario,
  inicioPeriodo,
  masUsados,
  movimientosDesde,
  sinMoverse,
} from '../inventario-resumen.util';
import { textoExistencia } from '../inventario-unidades.util';
import { InventarioService } from '../inventario.service';
import { ProductoMovimientosDialogComponent } from '../productos/producto-movimientos-dialog.component';

type Informe = 'dinero' | 'usados' | 'quietos' | 'movimientos';

/** Spec 151 — cada informe contesta una pregunta y cada renglón abre su detalle. */
@Component({
  selector: 'app-reportes',
  templateUrl: './reportes.component.html',
  styleUrls: ['../almacen/almacen.scss', '../dashboard-inventario/inventario-panel.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class ReportesComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly paso = 20;
  loading = true;
  ver: Informe = 'dinero';
  dias = 30;
  limite = this.paso;

  dinero: DineroInventario = dineroEnInventario([]);
  usados: ProductoUsado[] = [];
  quietos: Producto[] = [];
  tipos: { tipo: Movimiento['tipo']; etiqueta: string; total: number }[] = [];

  readonly informes: ReadonlyArray<{ valor: Informe; etiqueta: string }> = [
    { valor: 'dinero', etiqueta: '¿En qué está mi dinero?' },
    { valor: 'usados', etiqueta: '¿Qué sale más?' },
    { valor: 'quietos', etiqueta: '¿Qué no se mueve?' },
    { valor: 'movimientos', etiqueta: '¿Cuánto entró y salió?' },
  ];
  readonly periodos: ReadonlyArray<{ dias: number; etiqueta: string }> = [
    { dias: 7, etiqueta: '7 días' },
    { dias: 30, etiqueta: '30 días' },
    { dias: 90, etiqueta: '90 días' },
  ];
  readonly dineroTexto = (n: number): string => formatMoneyMx(n, 0);

  private productos: Producto[] = [];
  private movimientos: Movimiento[] = [];

  constructor(
    private avisos: AvisosService,
    private inventario: InventarioService,
    private dialog: MatDialog,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  get desde(): string {
    return formatLocalDate(inicioPeriodo(this.dias));
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.ver = this.informes.find((i) => i.valor === params.get('ver'))?.valor || 'dinero';
      this.dias = this.periodos.find((p) => String(p.dias) === params.get('dias'))?.dias || 30;
      this.limite = this.paso;
      this.calcular();
    });
    combineLatest([this.inventario.getProductos(), this.inventario.getTodosLosMovimientos()])
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ([productos, movimientos]) => {
          this.productos = productos;
          this.movimientos = movimientos;
          this.calcular();
          this.loading = false;
        },
        error: (error) => {
          this.loading = false;
          void this.avisos.error(error, 'cargar los informes');
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Queda en la dirección, para que «Atrás» regrese al mismo informe. */
  cambiar(cambio: { ver?: Informe; dias?: number }): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: cambio,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  verHistorial(producto: Producto): void {
    this.dialog.open(ProductoMovimientosDialogComponent, { ...ADMIN_DIALOG_FORM, data: { producto } });
  }

  existencia(p: Producto): string {
    return textoExistencia(p.stock_actual, p);
  }

  salieron(u: ProductoUsado): string {
    return textoExistencia(u.cantidad, u.producto);
  }

  costoDe(p: Producto): number {
    return (Number(p.stock_actual) || 0) * (Number(p.precio_compra) || 0);
  }

  imprimir(): void {
    window.print();
  }

  exportar(): void {
    const nombre = `inventario_${this.ver}_${formatLocalDate(new Date())}`;
    if (this.ver === 'dinero') {
      exportToCsv(nombre, this.dinero.categorias, [
        { header: 'Categoría', value: (c) => c.etiqueta },
        { header: 'Productos', value: (c) => c.productos },
        { header: 'Te costó', value: (c) => c.costo.toFixed(2) },
        { header: 'Si vendes todo', value: (c) => c.venta.toFixed(2) },
      ]);
    } else if (this.ver === 'usados') {
      exportToCsv(nombre, this.usados, [
        { header: 'Producto', value: (u) => u.producto.nombre },
        { header: 'Salió', value: (u) => u.cantidad },
        { header: 'Unidad', value: (u) => u.producto.unidad_medida },
        { header: 'Hay', value: (u) => u.producto.stock_actual },
        { header: 'Alcanza para (días)', value: (u) => u.alcanza },
      ]);
    } else if (this.ver === 'quietos') {
      exportToCsv(nombre, this.quietos, [
        { header: 'Producto', value: (p) => p.nombre },
        { header: 'Hay', value: (p) => p.stock_actual },
        { header: 'Unidad', value: (p) => p.unidad_medida },
        { header: 'Te costó', value: (p) => this.costoDe(p).toFixed(2) },
      ]);
    } else {
      const nombres = new Map(this.productos.map((p) => [p.id, p.nombre]));
      exportToCsv(nombre, movimientosDesde(this.movimientos, this.dias), [
        { header: 'Fecha', value: (m) => m.created_at },
        { header: 'Tipo', value: (m) => m.tipo },
        { header: 'Producto', value: (m) => nombres.get(m.producto_id) || 'Producto borrado' },
        { header: 'Cantidad', value: (m) => m.cantidad },
      ]);
    }
  }

  private calcular(): void {
    const recientes = movimientosDesde(this.movimientos, this.dias);
    const cuantos = (tipo: Movimiento['tipo']): number => recientes.filter((m) => m.tipo === tipo).length;
    this.dinero = dineroEnInventario(this.productos);
    this.usados = masUsados(this.productos, recientes, this.dias);
    this.quietos = sinMoverse(this.productos, recientes, inicioPeriodo(this.dias));
    this.tipos = [
      { tipo: 'entrada', etiqueta: 'Entradas', total: cuantos('entrada') },
      { tipo: 'salida', etiqueta: 'Salidas', total: cuantos('salida') },
      { tipo: 'merma', etiqueta: 'Mermas', total: cuantos('merma') },
      { tipo: 'ajuste', etiqueta: 'Correcciones de conteo', total: cuantos('ajuste') },
    ];
  }
}
