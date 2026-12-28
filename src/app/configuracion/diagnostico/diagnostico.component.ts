import { mostrarFalla } from '../../core/ui/mensajes';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import Swal from '../../core/ui/katzen-swal';
import {
  GrupoError,
  RenglonUso,
  agruparErrores,
  leerClaveAccion,
  nombrePantalla,
  personasActivas,
  sumarUso,
} from '../../core/diagnostico/diagnostico.util';
import { DatosDiagnostico, DiagnosticoLecturaService } from './diagnostico-lectura.service';

/** Pantallas del menú: si no aparecen en el uso, nadie las abrió en el periodo. */
const PANTALLAS_MENU = [
  'admin_inicio',
  'admin_visitas',
  'admin_citas',
  'admin_banios',
  'admin_pension',
  'admin_vacunas',
  'admin_historiales',
  'admin_recordatorios',
  'admin_clientes',
  'admin_pacientes-admin',
  'admin_inventario',
  'admin_inventario_productos',
  'admin_inventario_movimientos',
  'admin_inventario_ordenes',
  'admin_inventario_alertas',
  'admin_inventario_reportes',
  'admin_inventario_proveedores',
  'admin_finanzas',
  'admin_consentimientos',
  'admin_servicios-clinica',
  'admin_usuarios',
];

const ETIQUETA_TIPO: Record<string, string> = {
  no_controlado: 'Falla del sistema',
  promesa: 'Falla del sistema',
  version: 'Versión vieja abierta',
  mostrado: 'Aviso que vio el personal',
};

/**
 * Spec 134 — Configuración → Diagnóstico: qué está fallando, qué se usa y qué no.
 * Solo lectura (más «borrar errores viejos»).
 */
@Component({
  selector: 'app-diagnostico',
  templateUrl: './diagnostico.component.html',
  styleUrls: ['./diagnostico.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagnosticoComponent implements OnInit {
  periodo = 7;
  cargando = true;
  error = '';
  datos: DatosDiagnostico | null = null;

  grupos: GrupoError[] = [];
  fallas: GrupoError[] = [];
  avisos: GrupoError[] = [];
  pantallas: Array<RenglonUso & { nombre: string }> = [];
  botones: Array<RenglonUso & { pantalla: string; boton: string }> = [];
  negocio: Array<{ nombre: string; total: number }> = [];
  sinUso: string[] = [];
  personas = 0;
  abierto: string | null = null;
  maxPantalla = 1;

  constructor(
    private readonly lectura: DiagnosticoLecturaService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    void this.cargar();
  }

  async cambiarPeriodo(dias: number): Promise<void> {
    this.periodo = dias;
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.cargando = true;
    this.error = '';
    this.cdr.markForCheck();
    try {
      this.datos = await this.lectura.leer(this.periodo);
      this.calcular(this.datos);
    } catch {
      this.error =
        'No se pudo leer el diagnóstico. Revisa tu conexión; si sigue, pide que se publiquen las reglas de la spec 134.';
    } finally {
      this.cargando = false;
      this.cdr.markForCheck();
    }
  }

  private calcular(d: DatosDiagnostico): void {
    this.grupos = agruparErrores(d.errores);
    this.fallas = this.grupos.filter((g) => g.tipo !== 'mostrado');
    this.avisos = this.grupos.filter((g) => g.tipo === 'mostrado');
    const pantallas = sumarUso(d.uso, 'pantallas');
    this.pantallas = pantallas.map((r) => ({ ...r, nombre: nombrePantalla(r.clave) }));
    this.maxPantalla = Math.max(1, ...this.pantallas.map((p) => p.total));
    const acciones = sumarUso(d.uso, 'acciones').map((r) => ({ ...r, ...leerClaveAccion(r.clave) }));
    this.negocio = acciones.filter((a) => a.negocio).map((a) => ({ nombre: a.boton, total: a.total }));
    this.botones = acciones.filter((a) => !a.negocio).slice(0, 25);
    const usadas = new Set(pantallas.map((p) => p.clave));
    this.sinUso = PANTALLAS_MENU.filter((k) => !usadas.has(k)).map(nombrePantalla);
    this.personas = personasActivas(d.uso);
  }

  get totalFallas(): number {
    return this.fallas.reduce((s, g) => s + g.veces, 0);
  }

  get totalAvisos(): number {
    return this.avisos.reduce((s, g) => s + g.veces, 0);
  }

  get visitas(): number {
    return this.pantallas.reduce((s, p) => s + p.total, 0);
  }

  etiquetaTipo(tipo: string): string {
    return ETIQUETA_TIPO[tipo] || tipo;
  }

  nombrePantalla(ruta: string): string {
    return nombrePantalla(ruta.replace(/\//g, '_'));
  }

  nombresPantallas(rutas: string[]): string {
    return [...new Set(rutas.map((r) => this.nombrePantalla(r)))].join(' · ');
  }

  alternar(firma: string): void {
    this.abierto = this.abierto === firma ? null : firma;
    this.cdr.markForCheck();
  }

  cuando(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  async borrarViejos(): Promise<void> {
    const r = await Swal.fire({
      icon: 'question',
      title: '¿Borrar errores de más de 30 días?',
      text: 'Solo se borra el registro de errores viejos; los datos de la clínica no se tocan. No se puede deshacer.',
      showCancelButton: true,
      confirmButtonText: 'Borrar',
      cancelButtonText: 'Cancelar',
    });
    if (!r.isConfirmed) return;
    try {
      const n = await this.lectura.borrarErroresViejos(30);
      void Swal.fire({
        icon: 'success',
        title: n ? `Listo: ${n} ${n === 1 ? 'día borrado' : 'días borrados'}` : 'No había errores viejos',
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      void mostrarFalla(error, 'borrar los errores viejos');
    }
  }

  trackGrupo = (_: number, g: GrupoError) => g.firma;
}
