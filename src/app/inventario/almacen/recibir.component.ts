import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from '../../core/ui/katzen-swal';
import { AvisosService } from '../../core/avisos/avisos.service';
import { staffRoleIsAdminOperativo } from '../../core/config/staff-role.config';
import { LoggerService } from '../../core/logger.service';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { filtrarProductos, getProductoDisplayLabel, productosConCodigo } from '../../core/utils/producto-search.util';
import { CategoriaProducto, Producto, Proveedor } from '../../shared/inventario.models';
import { EntradaGuardada, InventarioService, LineaEntrada } from '../inventario.service';
import {
  aUnidadDeUso,
  contenidoPorPresentacion,
  nombreUnidad,
  redondearCantidad,
  textoExistencia,
} from '../inventario-unidades.util';
import { ETIQUETA_CATEGORIA_PRODUCTO } from '../productos/producto-identificacion.util';
import { esMercancia, etiquetaExistencia, leerCaducidad, pideCaducidad } from './almacen.util';
import { camaraPuedeEscanear } from './escaner-camara.component';

interface Renglon {
  clave: string;
  nombre: string;
  habia: number;
  cantidad: number;
  /** Para contar en frascos o cajas y guardar en la unidad de uso (spec 139). */
  producto?: Producto;
  /** «frascos» si se compra por presentación; vacío si se cuenta por pieza. */
  unidad: string;
  pideCaducidad: boolean;
  lote: string;
  caducidad: string;
  caducidadMal?: boolean;
  costo: number | null;
  nuevo?: LineaEntrada['nuevo'];
}

/** Spec 146 — «Llegó mercancía»: se escanea todo y se guarda una sola vez. */
@Component({
  selector: 'app-recibir',
  templateUrl: './recibir.component.html',
  styleUrls: ['./almacen.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class RecibirComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  @ViewChild('campo') campo?: ElementRef<HTMLInputElement>;
  @ViewChild('campoNombre') campoNombre?: ElementRef<HTMLInputElement>;

  /** Peluquería y diagnóstico son servicios en el catálogo; lo que llega en cajas entra en una de estas. */
  readonly categorias = (['medicamento', 'vacuna', 'alimento', 'accesorio', 'quirurgico'] as CategoriaProducto[]).map(
    (valor) => ({ valor, etiqueta: ETIQUETA_CATEGORIA_PRODUCTO[valor] })
  );
  readonly hayCamara = camaraPuedeEscanear();

  esAdmin = false;
  camara = false;
  guardando = false;
  productos: Producto[] = [];
  proveedores: Proveedor[] = [];
  texto = '';
  sugeridos: Producto[] = [];
  /** Spec 153: la lista completa, para quien no tiene código que escanear. */
  viendoLista = false;
  noEsta = false;
  /** Cómo se llegó al alta: cambia lo que se le dice a la persona. */
  origenNuevo: 'boton' | 'texto' | 'codigo' = 'boton';
  nuevoNombre = '';
  nuevoCategoria: CategoriaProducto = 'medicamento';
  nuevoCodigo = '';
  private codigoPendiente = '';
  lineas: Renglon[] = [];
  proveedorId = '';
  factura = '';
  guardada: EntradaGuardada | null = null;
  private lineasGuardadas: Renglon[] = [];

  constructor(
    private inventario: InventarioService,
    private authProfile: AuthProfileService,
    private avisos: AvisosService,
    private logger: LoggerService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.codigoPendiente = this.route.snapshot.queryParamMap.get('codigo') || '';
    this.authProfile
      .getEffectiveStaffRole()
      .then((rol) => (this.esAdmin = staffRoleIsAdminOperativo(rol)))
      .catch((error) => this.logger.error('Llegó mercancía: no se pudo leer el rol', error));
    this.inventario
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (productos) => {
          this.productos = productos.filter(esMercancia);
          // «Contar» manda aquí el código que no encontró.
          const codigo = this.codigoPendiente;
          this.codigoPendiente = '';
          if (codigo) this.agregarCodigo(codigo);
          for (const l of this.lineas) {
            const p = l.nuevo ? undefined : this.productos.find((x) => x.id === l.clave);
            if (p) {
              l.habia = Number(p.stock_actual) || 0;
              l.producto = p;
            }
          }
        },
        error: (error) => this.mostrarError(error, 'cargar los productos'),
      });
    this.inventario
      .getProveedores()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (proveedores) => (this.proveedores = proveedores),
        error: (error) => this.logger.error('Llegó mercancía: sin proveedores', error),
      });
  }

  /** El lector escribe donde está el cursor: la pantalla abre lista para escanear. */
  ngAfterViewInit(): void {
    setTimeout(() => this.campo?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  nombre(p: Producto): string {
    return getProductoDisplayLabel(p);
  }

  escribir(texto: string): void {
    this.texto = texto;
    this.noEsta = false;
    this.viendoLista = false;
    this.sugeridos = texto.trim().length > 1 ? filtrarProductos(this.productos, texto).slice(0, 6) : [];
  }

  /** Enter: lo manda el lector después del código, o la persona después de escribir. */
  alEscanear(): void {
    this.agregarCodigo(this.texto);
  }

  agregarCodigo(codigo: string): void {
    const texto = codigo.trim();
    if (!texto) return;
    this.viendoLista = false;
    const conCodigo = productosConCodigo(this.productos, texto);
    if (conCodigo.length === 1) return this.agregar(conCodigo[0]);
    if (conCodigo.length > 1) {
      this.texto = texto;
      this.sugeridos = conCodigo;
      return;
    }
    const pendiente = this.lineas.find((l) => l.nuevo?.codigo === texto);
    if (pendiente) {
      this.cambiar(pendiente, 1);
      return this.limpiarBusqueda();
    }
    const parecidos = filtrarProductos(this.productos, texto);
    // Un código sin letras es del empaque: si solo se parece a otro, no se suma solo.
    const esCodigo = /^\d{6,}$/.test(texto);
    if (parecidos.length === 1 && !esCodigo) return this.agregar(parecidos[0]);
    this.texto = texto;
    this.sugeridos = parecidos.slice(0, 6);
    if (!parecidos.length) this.esNuevo();
  }

  /** Lo pide la persona cuando los parecidos no son el que llegó, o sale solo si no hay ninguno. */
  esNuevo(): void {
    const texto = this.texto.trim();
    const esCodigo = /^\d{6,}$/.test(texto);
    this.origenNuevo = esCodigo ? 'codigo' : 'texto';
    this.nuevoCodigo = esCodigo ? texto : '';
    this.nuevoNombre = esCodigo ? '' : texto;
    this.sugeridos = [];
    this.noEsta = true;
  }

  /** Sin código que escanear: el catálogo por nombre, y escribir lo acorta. */
  verLista(): void {
    this.limpiarBusqueda();
    this.viendoLista = true;
    this.sugeridos = [...this.productos].sort((a, b) => this.nombre(a).localeCompare(this.nombre(b), 'es'));
  }

  abrirNuevo(): void {
    this.limpiarBusqueda();
    this.origenNuevo = 'boton';
    this.nuevoNombre = '';
    this.nuevoCodigo = '';
    this.noEsta = true;
    setTimeout(() => this.campoNombre?.nativeElement.focus());
  }

  get tituloNuevo(): string {
    if (this.origenNuevo === 'codigo') return 'Ese código no está guardado. Si es un producto nuevo, agrégalo aquí.';
    if (this.origenNuevo === 'texto') return 'No está en el catálogo. Agrégalo aquí mismo.';
    return 'Producto nuevo.';
  }

  agregar(p: Producto): void {
    const id = p.id || '';
    const existente = this.lineas.find((l) => l.clave === id);
    if (existente) this.cambiar(existente, 1);
    else {
      this.lineas.unshift({
        clave: id,
        nombre: this.nombre(p),
        habia: Number(p.stock_actual) || 0,
        cantidad: 1,
        producto: p,
        unidad: this.unidadDe(p),
        pideCaducidad: pideCaducidad(p),
        lote: '',
        caducidad: '',
        costo: redondearCantidad((Number(p.precio_compra) || 0) * contenidoPorPresentacion(p)),
      });
    }
    this.guardada = null;
    this.limpiarBusqueda();
  }

  agregarNuevo(): void {
    const nombre = this.nuevoNombre.trim();
    if (!nombre) {
      this.avisos.revisa('Escribe cómo se llama el producto.');
      return;
    }
    const codigo = this.nuevoCodigo.trim();
    const conEseCodigo = codigo
      ? productosConCodigo(this.productos, codigo).map((p) => this.nombre(p))[0] ||
        this.lineas.find((l) => l.nuevo?.codigo === codigo)?.nombre
      : '';
    if (conEseCodigo) {
      this.avisos.revisa(`Ese código ya es de ${conEseCodigo}.`);
      return;
    }
    const categoria = this.nuevoCategoria;
    this.lineas.unshift({
      clave: `nuevo-${Date.now()}`,
      nombre,
      habia: 0,
      cantidad: 1,
      unidad: '',
      pideCaducidad: pideCaducidad({ categoria }),
      lote: '',
      caducidad: '',
      costo: null,
      nuevo: { nombre, categoria, codigo },
    });
    this.guardada = null;
    this.limpiarBusqueda();
  }

  /** Frascos o cajas, como viene en la nota; vacío si se cuenta por pieza. */
  private unidadDe(p: Producto): string {
    if (contenidoPorPresentacion(p) > 1) return nombreUnidad(p.unidad_compra);
    const u = nombreUnidad(p.unidad_medida);
    return u === 'unidades' || u === 'piezas' ? '' : u;
  }

  /** Lo que entra al inventario, en la unidad de uso. */
  private enUso(l: Renglon): number {
    return aUnidadDeUso(Number(l.cantidad) || 0, true, l.producto);
  }

  etiqueta(p: Producto): string {
    return etiquetaExistencia(p).texto;
  }

  existencia(l: Renglon): string {
    const quedan = l.habia + this.enUso(l);
    if (!l.unidad) return `Había ${l.habia}, quedan ${quedan}`;
    return `Había ${textoExistencia(l.habia, l.producto)}, quedan ${textoExistencia(quedan, l.producto)}`;
  }

  limpiarBusqueda(): void {
    this.texto = '';
    this.viendoLista = false;
    this.sugeridos = [];
    this.noEsta = false;
    if (!this.camara) this.campo?.nativeElement.focus();
  }

  cambiar(l: Renglon, d: number): void {
    l.cantidad = (Number(l.cantidad) || 0) + d;
    if (l.cantidad <= 0) this.lineas = this.lineas.filter((x) => x !== l);
  }

  get resumen(): string {
    const n = this.lineas.length;
    return n === 1 ? '1 producto' : `${n} productos`;
  }

  textoEntraron(n: number): string {
    return n === 1 ? 'Entró 1 producto' : `Entraron ${n} productos`;
  }

  async guardar(): Promise<void> {
    if (this.guardando || !this.lineas.length) return;
    const sinCantidad = this.lineas.find((l) => !(Number(l.cantidad) > 0));
    if (sinCantidad) {
      this.avisos.revisa(`Falta cuánto llegó de ${sinCantidad.nombre}.`);
      return;
    }
    for (const l of this.lineas) l.caducidadMal = !!l.caducidad.trim() && !leerCaducidad(l.caducidad);
    if (this.lineas.some((l) => l.caducidadMal)) {
      this.avisos.revisa('Escribe la caducidad como mes/año, por ejemplo 11/2027.');
      return;
    }
    this.guardando = true;
    try {
      this.guardada = await this.inventario.registrarEntradaVarios(
        this.lineas.map((l) => ({
          ...(l.nuevo ? { nuevo: l.nuevo } : { productoId: l.clave }),
          cantidad: this.enUso(l),
          lote: l.lote.trim(),
          caducidad: leerCaducidad(l.caducidad),
          ...(this.esAdmin && l.costo !== null
            ? { costoUnitario: redondearCantidad((Number(l.costo) || 0) / contenidoPorPresentacion(l.producto)) }
            : {}),
        })),
        { proveedorId: this.proveedorId, factura: this.factura }
      );
      this.lineasGuardadas = this.lineas;
      this.lineas = [];
      this.proveedorId = '';
      this.factura = '';
      this.camara = false;
    } catch (error) {
      this.mostrarError(error, 'guardar la entrada');
    } finally {
      this.guardando = false;
    }
  }

  async deshacer(): Promise<void> {
    if (!this.guardada || this.guardando) return;
    this.guardando = true;
    try {
      await this.inventario.deshacerEntrada(this.guardada);
      this.guardada = null;
      this.lineas = this.lineasGuardadas;
    } catch (error) {
      this.mostrarError(error, 'deshacer la entrada');
    } finally {
      this.guardando = false;
    }
  }

  camaraFallo(error: unknown): void {
    this.camara = false;
    this.logger.error('Llegó mercancía: cámara', error);
    this.avisos.aviso('No se pudo abrir la cámara', 'Revisa el permiso de la cámara o escribe el código.');
  }

  /** Lo usa el guard de la ruta: no perder lo escaneado por salir sin querer. */
  async puedeSalir(): Promise<boolean> {
    if (!this.lineas.length) return true;
    const r = await Swal.fire({
      icon: 'question',
      title: '¿Salir sin guardar?',
      text: `Tienes ${this.resumen} sin guardar.`,
      showCancelButton: true,
      confirmButtonText: 'Salir sin guardar',
      cancelButtonText: 'Seguir aquí',
    });
    return r.isConfirmed;
  }

  @HostListener('window:beforeunload', ['$event'])
  alCerrarPestana(evento: BeforeUnloadEvent): void {
    if (this.lineas.length) evento.preventDefault();
  }

  private mostrarError(error: unknown, accion: string): void {
    this.logger.error(`Llegó mercancía: ${accion}`, error);
    void this.avisos.error(error, accion);
  }

  trackProducto(_: number, p: Producto): string {
    return p.id || p.codigo_barras;
  }

  trackLinea(_: number, l: Renglon): string {
    return l.clave;
  }
}
