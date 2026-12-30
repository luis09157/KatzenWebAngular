import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AvisosService } from '../../core/avisos/avisos.service';
import { ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { exportToCsv } from '../../core/utils/csv-export.util';
import { formatLocalDate, formatMoneyMx, parseLocalDate } from '../../core/utils/periodo-filtro.util';
import { Movimiento, Producto } from '../../shared/inventario.models';
import {
  DineroInventario,
  EleccionPeriodo,
  PeriodoInforme,
  ProductoUsado,
  dineroEnInventario,
  inicioPeriodo,
  masUsados,
  movimientosEntre,
  periodoInforme,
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
  dias: EleccionPeriodo = 30;
  desdeElegido = '';
  hastaElegido = '';
  periodo: PeriodoInforme = periodoInforme(30, []);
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
  readonly periodos: ReadonlyArray<{ dias: EleccionPeriodo; etiqueta: string }> = [
    { dias: 7, etiqueta: '7 días' },
    { dias: 30, etiqueta: '30 días' },
    { dias: 90, etiqueta: '90 días' },
    { dias: 365, etiqueta: '1 año' },
    { dias: 'todo', etiqueta: 'Todo' },
    { dias: 'rango', etiqueta: 'Desde–Hasta' },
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
    return formatLocalDate(this.periodo.desde);
  }

  get hasta(): string {
    return formatLocalDate(this.periodo.hasta);
  }

  /** «en los últimos 30 días», «desde el principio», «del 01/01/2025 al 31/03/2025». */
  get periodoTexto(): string {
    const corta = (d: Date): string =>
      d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
    if (this.dias === 'todo') return 'desde el principio';
    if (this.dias === 'rango') return `del ${corta(this.periodo.desde)} al ${corta(this.periodo.hasta)}`;
    return this.dias === 365 ? 'en el último año' : `en los últimos ${this.dias} días`;
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.ver = this.informes.find((i) => i.valor === params.get('ver'))?.valor || 'dinero';
      this.dias = this.periodos.find((p) => String(p.dias) === params.get('dias'))?.dias || 30;
      this.desdeElegido = params.get('desde') || this.desdeElegido || formatLocalDate(inicioPeriodo(30));
      this.hastaElegido = params.get('hasta') || this.hastaElegido || formatLocalDate(new Date());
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
  cambiar(cambio: { ver?: Informe; dias?: EleccionPeriodo; desde?: string; hasta?: string }): void {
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
      exportToCsv(nombre, movimientosEntre(this.movimientos, this.periodo.desde, this.periodo.hasta), [
        { header: 'Fecha', value: (m) => m.created_at },
        { header: 'Tipo', value: (m) => m.tipo },
        { header: 'Producto', value: (m) => nombres.get(m.producto_id) || 'Producto borrado' },
        { header: 'Cantidad', value: (m) => m.cantidad },
      ]);
    }
  }

  private calcular(): void {
    const rango = { desde: parseLocalDate(this.desdeElegido), hasta: parseLocalDate(this.hastaElegido) };
    this.periodo = periodoInforme(this.dias, this.movimientos, rango);
    const recientes = movimientosEntre(this.movimientos, this.periodo.desde, this.periodo.hasta);
    const cuantos = (tipo: Movimiento['tipo']): number => recientes.filter((m) => m.tipo === tipo).length;
    this.dinero = dineroEnInventario(this.productos);
    this.usados = masUsados(this.productos, recientes, this.periodo.dias);
    // En periodos largos, «recién dado de alta» sigue siendo de los últimos 90 días, no de todo el periodo.
    const nuevosDesde = new Date(Math.max(this.periodo.desde.getTime(), inicioPeriodo(90).getTime()));
    this.quietos = sinMoverse(this.productos, recientes, nuevosDesde);
    this.tipos = [
      { tipo: 'entrada', etiqueta: 'Entradas', total: cuantos('entrada') },
      { tipo: 'salida', etiqueta: 'Salidas', total: cuantos('salida') },
      { tipo: 'merma', etiqueta: 'Mermas', total: cuantos('merma') },
      { tipo: 'ajuste', etiqueta: 'Correcciones de conteo', total: cuantos('ajuste') },
    ];
  }
}
