import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from '../../core/ui/katzen-swal';
import { AvisosService } from '../../core/avisos/avisos.service';
import { ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { LoggerService } from '../../core/logger.service';
import { Producto } from '../../shared/inventario.models';
import {
  EtiquetaExistencia,
  VistaAlmacen,
  caducaPronto,
  caducidadCorta,
  caducidadParaCampo,
  diasParaCaducar,
  esMercancia,
  etiquetaExistencia,
  faltaPrecio,
  filtrarAlmacen,
  leerCaducidad,
  textoListaPorPedir,
} from './almacen.util';
import { categoriasDelCatalogo, esPorPedir } from '../inventario-catalogo-filtro.util';
import { InventarioService } from '../inventario.service';
import { nombreUnidad, permiteDecimales, redondearCantidad, textoExistencia } from '../inventario-unidades.util';
import { SalidaDialogComponent } from '../movimientos/salida-dialog.component';
import { etiquetaCategoriaProducto } from '../productos/producto-identificacion.util';

/** Spec 146 — Inventario para las veterinarias: buscar, ver cuánto hay y sacar. Sin costos. */
@Component({
  selector: 'app-almacen-dia',
  templateUrl: './almacen-dia.component.html',
  styleUrls: ['./almacen.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class AlmacenDiaComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  readonly paso = 40;

  loading = true;
  ocupado = false;
  productos: Producto[] = [];
  filtrados: Producto[] = [];
  categorias: Array<{ valor: string; etiqueta: string }> = [];
  vistas: Array<{ valor: VistaAlmacen; etiqueta: string; total: number | null }> = [];
  vista: VistaAlmacen = 'todo';
  categoria = '';
  texto = '';
  limite = this.paso;
  elegido: Producto | null = null;
  aviso: { texto: string; productoId?: string } | null = null;

  constructor(
    private inventario: InventarioService,
    private dialog: MatDialog,
    private route: ActivatedRoute,
    private avisos: AvisosService,
    private logger: LoggerService
  ) {}

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('vista') === 'pedir') this.vista = 'pedir';
    this.inventario
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (productos) => {
          this.productos = productos.filter(esMercancia);
          this.categorias = categoriasDelCatalogo(this.productos);
          this.loading = false;
          this.refrescar();
        },
        error: (error) => {
          this.loading = false;
          this.mostrarError(error, 'cargar el inventario');
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get visibles(): Producto[] {
    return this.filtrados.slice(0, this.limite);
  }

  get textoVacio(): string {
    if (this.texto.trim()) return 'Ningún producto coincide. Si acaba de llegar, agrégalo en «Llegó mercancía».';
    if (this.vista === 'pedir') return 'No hay nada por pedir.';
    if (this.vista === 'caduca') return 'Nada caduca pronto.';
    return 'Aún no hay productos. Empieza con «Llegó mercancía».';
  }

  get enlaceWhatsApp(): string {
    return `https://wa.me/?text=${encodeURIComponent(textoListaPorPedir(this.filtrados))}`;
  }

  existencia(p: Producto): EtiquetaExistencia {
    return etiquetaExistencia(p);
  }

  detalle(p: Producto): string {
    const partes = [etiquetaCategoriaProducto(p.categoria)];
    if (p.presentacion) partes.push(p.presentacion);
    partes.push(faltaPrecio(p) ? 'falta el precio' : `$${(Number(p.precio_venta) || 0).toLocaleString('es-MX')}${this.porCantidad(p) ? ` por ${nombreUnidad(p.unidad_medida, 1)}` : ''}`);
    if (p.fecha_caducidad && Number(p.stock_actual) > 0) {
      const dias = diasParaCaducar(p);
      partes.push(`${dias !== null && dias < 0 ? 'caducó' : 'caduca'} ${caducidadCorta(p.fecha_caducidad)}`);
    }
    return partes.join(' · ');
  }

  buscar(texto: string): void {
    this.texto = texto;
    // Quien busca quiere encontrarlo, esté en la vista que esté.
    if (texto.trim()) {
      this.vista = 'todo';
      this.categoria = '';
    }
    this.limite = this.paso;
    this.refrescar();
  }

  ver(vista: VistaAlmacen): void {
    this.vista = vista;
    this.categoria = '';
    this.limite = this.paso;
    this.refrescar();
  }

  verCategoria(valor: string): void {
    this.vista = 'todo';
    this.categoria = this.categoria === valor ? '' : valor;
    this.limite = this.paso;
    this.refrescar();
  }

  private refrescar(): void {
    const sinPrecio = this.productos.filter(faltaPrecio).length;
    this.vistas = [
      { valor: 'todo', etiqueta: 'Todo', total: null },
      { valor: 'pedir', etiqueta: 'Por pedir', total: this.productos.filter(esPorPedir).length },
      { valor: 'caduca', etiqueta: 'Caduca pronto', total: this.productos.filter((p) => caducaPronto(p)).length },
    ];
    if (sinPrecio) this.vistas.push({ valor: 'precio', etiqueta: 'Falta el precio', total: sinPrecio });
    else if (this.vista === 'precio') this.vista = 'todo';
    this.filtrados = filtrarAlmacen(this.productos, this.vista, { texto: this.texto, categoria: this.categoria });
  }

  /** ml, gramos y tabletas no salen de uno en uno: se pregunta cuánto. */
  porCantidad(p: Producto): boolean {
    return permiteDecimales(p.unidad_medida);
  }

  async useUno(p: Producto): Promise<void> {
    if (!p.id || this.ocupado) return;
    // SC-014: controlados y con receta solo salen desde la consulta del paciente.
    if (p.controlado || p.requiere_receta) {
      await Swal.fire({
        icon: 'info',
        title: 'Se descuenta desde la consulta',
        text: `${p.nombre} es controlado o lleva receta. Regístralo en la consulta del paciente.`,
      });
      return;
    }
    this.ocupado = true;
    // La lista se actualiza sola al guardar: se calcula antes.
    const quedan = Math.max(0, (Number(p.stock_actual) || 0) - 1);
    try {
      await this.inventario.registrarSalida(p.id, 1, 'uso_consulta');
      this.aviso = {
        texto: `Salió 1 de ${p.nombre}. Hay ${textoExistencia(quedan, p)}.`,
        productoId: p.id,
      };
    } catch (error) {
      this.mostrarError(error, 'sacar el producto');
    } finally {
      this.ocupado = false;
    }
  }

  async deshacer(): Promise<void> {
    const productoId = this.aviso?.productoId;
    if (!productoId || this.ocupado) return;
    this.ocupado = true;
    try {
      await this.inventario.regresarAlInventario([{ productoId, cantidad: 1 }], {
        motivo: 'Se deshizo una salida',
        observaciones: '',
      });
      this.aviso = { texto: 'Listo, se regresó al inventario.' };
    } catch (error) {
      this.mostrarError(error, 'regresar el producto');
    } finally {
      this.ocupado = false;
    }
  }

  sacar(p: Producto | null): void {
    this.dialog.open(SalidaDialogComponent, { ...ADMIN_DIALOG_FORM, data: { productoId: p?.id } });
  }

  /** Para arreglar un solo producto sin hacer un conteo completo. */
  async corregirCuantos(p: Producto | null): Promise<void> {
    if (!p?.id) return;
    const r = await Swal.fire({
      title: '¿Cuántos hay?',
      text: `${p.nombre}: el sistema dice ${textoExistencia(p.stock_actual, p)}. Escribe lo que contaste${this.porCantidad(p) ? ` en ${nombreUnidad(p.unidad_medida)}` : ''}.`,
      input: 'text',
      inputAttributes: { inputmode: 'decimal' },
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      inputValidator: (v) => {
        const n = Number(v.replace(',', '.'));
        if (!v.trim() || !(n >= 0)) return 'Escribe un número, o 0 si ya no hay.';
        return this.porCantidad(p) || Number.isInteger(n) ? null : 'Este producto se cuenta por pieza, sin decimales.';
      },
    });
    if (!r.isConfirmed) return;
    const hay = redondearCantidad(Number(String(r.value).replace(',', '.')));
    try {
      await this.inventario.registrarAjuste(p.id, hay, 'Se corrigió la existencia');
      this.aviso = { texto: `Listo. ${p.nombre}: hay ${textoExistencia(hay, p)}.` };
    } catch (error) {
      this.mostrarError(error, 'corregir la existencia');
    }
  }

  async cambiarCaducidad(p: Producto | null): Promise<void> {
    if (!p?.id) return;
    const r = await Swal.fire({
      title: 'Cambiar caducidad',
      text: `${p.nombre}: la fecha que caduca primero de lo que queda. Déjala vacía si ya no aplica.`,
      input: 'text',
      inputPlaceholder: 'mes/año',
      inputValue: caducidadParaCampo(p.fecha_caducidad),
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      inputValidator: (v) => (v.trim() && !leerCaducidad(v) ? 'Escríbela como mes/año, por ejemplo 11/2027' : null),
    });
    if (!r.isConfirmed) return;
    try {
      await this.inventario.cambiarCaducidad(p.id, leerCaducidad(String(r.value || '')));
    } catch (error) {
      this.mostrarError(error, 'cambiar la caducidad');
    }
  }

  private mostrarError(error: unknown, accion: string): void {
    this.logger.error(`Inventario: ${accion}`, error);
    void this.avisos.error(error, accion);
  }

  trackProducto(_: number, p: Producto): string {
    return p.id || p.codigo_barras;
  }

  trackVista(_: number, v: { valor: VistaAlmacen }): string {
    return v.valor;
  }

  trackCategoria(_: number, c: { valor: string }): string {
    return c.valor;
  }
}
