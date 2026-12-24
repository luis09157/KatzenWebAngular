import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CategoriaProducto, Producto } from '../../shared/inventario.models';
import { InventarioService, ResultadoFilaImport } from '../inventario.service';
import { exportToCsv } from '../../core/utils/csv-export.util';
import { ETIQUETA_CATEGORIA_PRODUCTO } from '../productos/producto-identificacion.util';
import {
  AccionImport,
  ENCABEZADOS_PLANTILLA,
  ETIQUETA_CAMPO,
  FILAS_EJEMPLO_PLANTILLA,
  FilaPlan,
  OPCIONES_IMPORT_DEFAULT,
  OpcionesImport,
  PlanImport,
  filasErroresParaCsv,
  filasPlantillaConCatalogo,
  planearImportacion,
  CampoImport,
} from './importar-inventario.util';
import { ArchivoNoLegibleError, Tabla, leerArchivoTabla, leerTextoSeparado } from './tabla-archivo.util';

type Paso = 'elegir' | 'revisar' | 'guardando' | 'listo';
type Filtro = 'todos' | AccionImport;

/**
 * Spec 133 — importar la lista de productos y lo contado. Tres pasos: elegir archivo (o pegar),
 * revisar qué va a pasar con cada fila, guardar con avance. Nada se escribe antes de «Importar».
 */
@Component({
  selector: 'app-importar-inventario-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './importar-inventario-dialog.component.html',
  styleUrls: ['./importar-inventario-dialog.component.scss'],
})
export class ImportarInventarioDialogComponent implements OnInit {
  paso: Paso = 'elegir';
  cargandoCatalogo = true;
  leyendo = false;
  errorArchivo = '';
  nombreArchivo = '';
  textoPegado = '';
  arrastrando = false;

  opciones: OpcionesImport = { ...OPCIONES_IMPORT_DEFAULT };
  readonly categorias = Object.entries(ETIQUETA_CATEGORIA_PRODUCTO).map(([valor, etiqueta]) => ({ valor: valor as CategoriaProducto, etiqueta }));

  plan: PlanImport | null = null;
  filtro: Filtro = 'todos';
  limite = 100;

  hechas = 0;
  total = 0;
  resultados: ResultadoFilaImport[] = [];
  errorGuardar = '';

  private catalogo: Producto[] = [];
  private tabla: Tabla = [];

  constructor(
    private readonly inventario: InventarioService,
    private readonly dialogRef: MatDialogRef<ImportarInventarioDialogComponent, boolean>,
    private readonly cdr: ChangeDetectorRef
  ) {
    dialogRef.disableClose = true;
  }

  async ngOnInit(): Promise<void> {
    try {
      this.catalogo = await this.inventario.leerCatalogoCompleto();
    } catch {
      this.errorArchivo = 'No se pudo leer el catálogo actual. Revisa tu conexión y vuelve a abrir esta ventana.';
    } finally {
      this.cargandoCatalogo = false;
      this.cdr.markForCheck();
    }
  }

  // ---------- Paso 1: elegir ----------

  descargarPlantillaVacia(): void {
    this.descargarFilas('plantilla-inventario', FILAS_EJEMPLO_PLANTILLA);
  }

  descargarPlantillaConCatalogo(): void {
    this.descargarFilas(`conteo-inventario-${new Date().toISOString().slice(0, 10)}`, filasPlantillaConCatalogo(this.catalogo));
  }

  private descargarFilas(nombre: string, filas: Array<Array<string | number>>): void {
    exportToCsv(
      nombre,
      filas,
      ENCABEZADOS_PLANTILLA.map((header, i) => ({ header, value: (f: Array<string | number>) => f[i] }))
    );
  }

  alSoltar(ev: DragEvent): void {
    ev.preventDefault();
    this.arrastrando = false;
    const archivo = ev.dataTransfer?.files?.[0];
    if (archivo) void this.leerArchivo(archivo);
  }

  alElegir(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (archivo) void this.leerArchivo(archivo);
  }

  async leerArchivo(archivo: File): Promise<void> {
    this.errorArchivo = '';
    if (archivo.size > 15 * 1024 * 1024) {
      this.errorArchivo = 'El archivo pesa más de 15 MB. Deja solo la hoja de productos y vuelve a intentar.';
      this.cdr.markForCheck();
      return;
    }
    this.leyendo = true;
    this.nombreArchivo = archivo.name;
    this.cdr.markForCheck();
    try {
      this.usarTabla(await leerArchivoTabla(archivo));
    } catch (e) {
      this.errorArchivo = e instanceof ArchivoNoLegibleError ? e.message : 'No se pudo leer el archivo. Guárdalo como .xlsx o CSV y vuelve a intentar.';
    } finally {
      this.leyendo = false;
      this.cdr.markForCheck();
    }
  }

  usarPegado(): void {
    this.errorArchivo = '';
    this.nombreArchivo = 'Texto pegado';
    this.usarTabla(leerTextoSeparado(this.textoPegado));
  }

  private usarTabla(tabla: Tabla): void {
    this.tabla = tabla;
    this.replanear();
    if (this.plan?.error) {
      this.errorArchivo = this.plan.error;
      this.plan = null;
      return;
    }
    this.paso = 'revisar';
  }

  // ---------- Paso 2: revisar ----------

  replanear(): void {
    this.plan = planearImportacion(this.tabla, this.catalogo, this.opciones);
    this.limite = 100;
    this.cdr.markForCheck();
  }

  get columnasReconocidas(): string[] {
    const c = this.plan?.columnas || {};
    return (Object.keys(c) as CampoImport[]).sort((a, b) => c[a]! - c[b]!).map((k) => ETIQUETA_CAMPO[k]);
  }

  get filasVisibles(): FilaPlan[] {
    const filas = this.plan?.filas || [];
    const f = this.filtro === 'todos' ? filas : filas.filter((x) => x.accion === this.filtro);
    return f.slice(0, this.limite);
  }

  get totalFiltradas(): number {
    const filas = this.plan?.filas || [];
    return this.filtro === 'todos' ? filas.length : filas.filter((x) => x.accion === this.filtro).length;
  }

  get porAplicar(): number {
    return (this.plan?.resumen.crear || 0) + (this.plan?.resumen.actualizar || 0);
  }

  get faltaColumnaExistencia(): boolean {
    return !!this.plan && this.plan.columnas.existencia === undefined;
  }

  etiquetaAccion(a: AccionImport): string {
    return { crear: 'Nuevo', actualizar: 'Se actualiza', sin_cambios: 'Sin cambios', error: 'Con error' }[a];
  }

  descargarErrores(): void {
    if (!this.plan) return;
    exportToCsv('filas-con-error', filasErroresParaCsv(this.plan), [
      { header: 'Fila', value: (r) => r.fila },
      { header: 'Nombre', value: (r) => r.nombre },
      { header: 'Código', value: (r) => r.codigo },
      { header: 'Problema', value: (r) => r.problema },
    ]);
  }

  volverAElegir(): void {
    this.paso = 'elegir';
    this.plan = null;
    this.tabla = [];
    this.nombreArchivo = '';
  }

  trackFila = (_: number, f: FilaPlan) => f.fila;

  // ---------- Paso 3: guardar ----------

  async importar(): Promise<void> {
    if (!this.plan || !this.porAplicar) return;
    this.paso = 'guardando';
    this.errorGuardar = '';
    this.hechas = 0;
    this.total = this.porAplicar;
    this.cdr.markForCheck();
    try {
      // Se vuelve a comparar con el catálogo de este momento (otra persona pudo vender o dar de alta).
      this.catalogo = await this.inventario.leerCatalogoCompleto();
      this.replanear();
      this.total = this.porAplicar;
      this.resultados = await this.inventario.importarFilas(this.plan!.filas, this.catalogo, (h, t) => {
        this.hechas = h;
        this.total = t;
        this.cdr.markForCheck();
      });
      this.paso = 'listo';
    } catch (e) {
      this.errorGuardar = e instanceof Error ? e.message : 'No se pudo importar. Inténtalo de nuevo.';
      this.paso = 'revisar';
    } finally {
      this.cdr.markForCheck();
    }
  }

  get okGuardadas(): number {
    return this.resultados.filter((r) => r.ok).length;
  }

  get fallidas(): ResultadoFilaImport[] {
    return this.resultados.filter((r) => !r.ok);
  }

  descargarFallidas(): void {
    exportToCsv('filas-que-no-se-guardaron', this.fallidas, [
      { header: 'Fila', value: (r) => r.fila },
      { header: 'Problema', value: (r) => r.mensaje },
    ]);
  }

  cerrar(): void {
    if (this.paso === 'guardando') return;
    this.dialogRef.close(this.paso === 'listo' && this.okGuardadas > 0);
  }
}
