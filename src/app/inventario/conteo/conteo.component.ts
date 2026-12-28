import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedModule } from '../../shared/shared.module';
import Swal from '../../core/ui/katzen-swal';
import { Producto } from '../../shared/inventario.models';
import { InventarioService } from '../inventario.service';
import { nombreUnidad, permiteDecimales, textoExistencia } from '../inventario-unidades.util';
import { ProductoDialogComponent } from '../productos/producto-dialog.component';
import { ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { staffRoleIsAdminOperativo } from '../../core/config/staff-role.config';
import { AuthProfileService } from '../../core/services/auth-profile.service';
import { contarAccion } from '../../core/diagnostico/diagnostico.service';
import {
  CLAVE_BORRADOR_CONTEO,
  Conteo,
  RenglonConteo,
  buscarPorCodigo,
  conteoNuevo,
  diferencia,
  filasParaAplicar,
  leerBorrador,
  quitar,
  registrar,
  renglonesHuerfanos,
  resumen,
  sinContar,
  sugerencias,
} from './conteo.util';
import { AvisosService } from '../../core/avisos/avisos.service';

/**
 * Spec 136 — Contar inventario: escanear (o buscar), escribir cuántos hay, Enter, siguiente.
 * Lo contado se guarda en este navegador mientras se cuenta (si se cierra, no se pierde) y al final
 * se aplica todo junto como ajustes.
 */
@Component({
  selector: 'app-conteo-inventario',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatProgressBarModule,
    MatTooltipModule,
    SharedModule,
  ],
  templateUrl: './conteo.component.html',
  styleUrls: ['./conteo.component.scss'],
})
export class ConteoComponent implements OnInit, AfterViewInit {
  @ViewChild('campoBuscar') campoBuscar?: ElementRef<HTMLInputElement>;
  @ViewChild('campoCantidad') campoCantidad?: ElementRef<HTMLInputElement>;

  cargando = true;
  errorCarga = '';
  productos: Producto[] = [];
  conteo: Conteo = conteoNuevo();

  busqueda = '';
  opciones: Producto[] = [];
  noEncontrado = '';
  elegido: Producto | null = null;
  cantidad: number | null = null;
  modo: 'sumar' | 'reemplazar' = 'sumar';
  avisoCantidad = '';
  ultimo = '';

  verSinContar = false;
  aplicando = false;
  hechas = 0;
  total = 0;

  /** Spec 146 — la ficha del producto lleva costo y precio: solo la abre administración. */
  esAdmin = false;
  private readonly authProfile = inject(AuthProfileService);
  private readonly router = inject(Router);

  constructor(
    private avisos: AvisosService,
    private readonly inventario: InventarioService,
    private readonly dialog: MatDialog,
    private readonly cdr: ChangeDetectorRef
  ) {}

  async ngOnInit(): Promise<void> {
    this.conteo = this.leerGuardado() ?? conteoNuevo();
    void this.authProfile.getEffectiveStaffRole().then((rol) => {
      this.esAdmin = staffRoleIsAdminOperativo(rol);
      this.cdr.markForCheck();
    });
    await this.cargarCatalogo();
  }

  ngAfterViewInit(): void {
    this.enfocarBuscar();
  }

  async cargarCatalogo(): Promise<void> {
    this.cargando = true;
    this.errorCarga = '';
    this.cdr.markForCheck();
    try {
      this.productos = await this.inventario.leerCatalogoCompleto();
    } catch {
      this.errorCarga = 'No se pudo leer el catálogo. Revisa tu conexión y vuelve a intentar.';
    } finally {
      this.cargando = false;
      this.cdr.markForCheck();
    }
  }

  // ---------- Buscar / escanear ----------

  alEscribir(): void {
    this.noEncontrado = '';
    this.opciones = this.busqueda.trim().length >= 2 ? sugerencias(this.productos, this.busqueda) : [];
  }

  /** Enter en el buscador: el lector de código manda el código y Enter. */
  alEnter(): void {
    const t = this.busqueda.trim();
    if (!t) return;
    const exacto = buscarPorCodigo(this.productos, t);
    if (exacto) return this.elegir(exacto);
    if (this.opciones.length === 1) return this.elegir(this.opciones[0]);
    if (!this.opciones.length) this.noEncontrado = t;
    this.cdr.markForCheck();
  }

  elegir(p: Producto): void {
    this.elegido = p;
    this.opciones = [];
    this.noEncontrado = '';
    this.avisoCantidad = '';
    const ya = this.renglonDe(p.id);
    this.modo = ya ? 'sumar' : 'sumar';
    this.cantidad = null;
    this.cdr.markForCheck();
    setTimeout(() => this.campoCantidad?.nativeElement.focus());
  }

  /** Spec 146 — lo que va en ml o tabletas lo dice, para no contar frascos por error. */
  existencia(p: Producto): string {
    return textoExistencia(p.stock_actual, p);
  }

  preguntaCantidad(p: Producto): string {
    return permiteDecimales(p.unidad_medida) ? `¿Cuánto hay, en ${nombreUnidad(p.unidad_medida)}?` : '¿Cuántos hay?';
  }

  renglonDe(id: string | undefined): RenglonConteo | undefined {
    return id ? this.conteo.renglones.find((r) => r.productoId === id) : undefined;
  }

  guardarCantidad(): void {
    if (!this.elegido) return;
    const n = Number(String(this.cantidad ?? '').replace(',', '.'));
    if (this.cantidad === null || String(this.cantidad).trim() === '' || !Number.isFinite(n)) {
      this.avisoCantidad = 'Escribe cuántos hay (0 si no hay ninguno).';
      this.cdr.markForCheck();
      return;
    }
    try {
      this.conteo = registrar(this.conteo, this.elegido, n, this.modo);
      this.guardarBorrador();
      const r = this.conteo.renglones[0];
      this.ultimo = `${r.nombre}: ${r.contado} contados`;
      this.cancelarElegido();
    } catch (e) {
      this.avisoCantidad = e instanceof Error ? e.message : 'Cantidad no válida.';
      this.cdr.markForCheck();
    }
  }

  cancelarElegido(): void {
    this.elegido = null;
    this.cantidad = null;
    this.busqueda = '';
    this.opciones = [];
    this.avisoCantidad = '';
    this.cdr.markForCheck();
    this.enfocarBuscar();
  }

  corregir(r: RenglonConteo): void {
    const p = this.productos.find((x) => x.id === r.productoId);
    if (!p) return;
    this.elegir(p);
    this.modo = 'reemplazar';
    this.cantidad = r.contado;
  }

  quitarRenglon(r: RenglonConteo): void {
    this.conteo = quitar(this.conteo, r.productoId);
    this.guardarBorrador();
    this.cdr.markForCheck();
  }

  /** El código no existe: alta rápida con ese código ya puesto. Las veterinarias lo registran sin precio. */
  darDeAlta(): void {
    if (!this.esAdmin) {
      void this.router.navigate(['/admin/inventario/recibir'], { queryParams: { codigo: this.noEncontrado } });
      return;
    }
    const codigo = this.noEncontrado;
    const ref = this.dialog.open(ProductoDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      data: { modoEdicion: false, producto: { codigo_barras: codigo, nombre: /\d{6,}/.test(codigo) ? '' : codigo } },
    });
    ref.afterClosed().subscribe(async (guardo) => {
      if (!guardo) return this.enfocarBuscar();
      await this.cargarCatalogo();
      const nuevo = buscarPorCodigo(this.productos, codigo);
      // La existencia inicial que pusieron en el alta ya cuenta; aquí solo se confirma el conteo.
      if (nuevo) this.elegir(nuevo);
      else this.enfocarBuscar();
    });
  }

  // ---------- Resumen y aplicar ----------

  get resumen() {
    return resumen(this.conteo, this.productos);
  }

  get pendientesSinContar(): Producto[] {
    return this.verSinContar ? sinContar(this.conteo, this.productos).slice(0, 200) : [];
  }

  diferencia(r: RenglonConteo): number {
    return diferencia(r);
  }

  textoDiferencia(r: RenglonConteo): string {
    const d = diferencia(r);
    return d === 0 ? 'Cuadra' : d > 0 ? `Sobran ${d}` : `Faltan ${-d}`;
  }

  async aplicar(): Promise<void> {
    if (!this.conteo.renglones.length || this.aplicando) return;
    this.aplicando = true;
    this.cdr.markForCheck();
    try {
      const actuales = await this.inventario.leerCatalogoCompleto();
      const filas = filasParaAplicar(this.conteo, actuales);
      const huerfanos = renglonesHuerfanos(this.conteo, actuales);
      const r = await Swal.fire({
        icon: 'question',
        title: filas.length
          ? `¿Ajustar ${filas.length} ${filas.length === 1 ? 'producto' : 'productos'}?`
          : 'Todo cuadra',
        html: filas.length
          ? `La existencia queda igual a lo que contaron y cada cambio queda en Movimientos como «Conteo de inventario».${
              huerfanos.length ? `<br><br>${huerfanos.length} ya no existen en el catálogo y se omiten.` : ''
            }`
          : 'Lo contado es igual a lo que dice el sistema. No hay nada que ajustar.',
        showCancelButton: !!filas.length,
        confirmButtonText: filas.length ? 'Ajustar' : 'Terminar conteo',
        cancelButtonText: 'Seguir contando',
      });
      if (!r.isConfirmed) return;
      if (filas.length) {
        this.total = filas.length;
        this.hechas = 0;
        const res = await this.inventario.importarFilas(filas, actuales, (h, t) => {
          this.hechas = h;
          this.total = t;
          this.cdr.markForCheck();
        });
        const malas = res.filter((x) => !x.ok);
        contarAccion('Conteo aplicado', res.length - malas.length);
        if (malas.length) {
          await Swal.fire({
            icon: 'warning',
            title: `${res.length - malas.length} ajustados, ${malas.length} no`,
            html: malas
              .slice(0, 10)
              .map((m) => `• ${this.conteo.renglones[m.fila - 1]?.nombre ?? 'Fila ' + m.fila}: ${m.mensaje}`)
              .join('<br>'),
          });
          // Se quedan en la lista solo los que no se pudieron ajustar, para reintentar.
          const pendientes = new Set(malas.map((m) => this.conteo.renglones[m.fila - 1]?.productoId));
          this.conteo = {
            ...this.conteo,
            renglones: this.conteo.renglones.filter((x) => pendientes.has(x.productoId)),
          };
          this.guardarBorrador();
          await this.cargarCatalogo();
          return;
        }
      }
      this.conteo = conteoNuevo();
      this.borrarBorrador();
      await this.cargarCatalogo();
      this.avisos.listo('Conteo terminado', 'Las existencias quedaron como las contaste.');
    } catch (e) {
      void this.avisos.error(e, 'aplicar conteo');
    } finally {
      this.aplicando = false;
      this.cdr.markForCheck();
      this.enfocarBuscar();
    }
  }

  async descartar(): Promise<void> {
    const r = await Swal.fire({
      icon: 'warning',
      title: '¿Descartar este conteo?',
      text: 'Se borra lo contado en esta pantalla. El inventario no cambia.',
      showCancelButton: true,
      confirmButtonText: 'Descartar',
      cancelButtonText: 'Cancelar',
    });
    if (!r.isConfirmed) return;
    this.conteo = conteoNuevo();
    this.borrarBorrador();
    this.cdr.markForCheck();
  }

  trackRenglon = (_: number, r: RenglonConteo) => r.productoId;

  // ---------- Borrador local ----------

  private leerGuardado(): Conteo | null {
    try {
      return leerBorrador(localStorage.getItem(CLAVE_BORRADOR_CONTEO));
    } catch {
      return null;
    }
  }

  private guardarBorrador(): void {
    try {
      localStorage.setItem(CLAVE_BORRADOR_CONTEO, JSON.stringify(this.conteo));
    } catch {
      /* sin almacenamiento: el conteo sigue en pantalla */
    }
  }

  private borrarBorrador(): void {
    try {
      localStorage.removeItem(CLAVE_BORRADOR_CONTEO);
    } catch {
      /* nada */
    }
  }

  private enfocarBuscar(): void {
    setTimeout(() => this.campoBuscar?.nativeElement.focus());
  }
}
