import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { AngularFireAuth } from '@angular/fire/compat/auth';
import firebase from 'firebase/compat/app';
import 'firebase/compat/database';
import { Subscription, filter } from 'rxjs';
import { ErrorMessagesService } from '../error-messages.service';
import {
  ErrorDiagnostico,
  LimitadorErrores,
  RUTA_DIAGNOSTICO,
  TipoError,
  claveSegura,
  diaLocal,
  esErrorDeVersion,
  esRuido,
  etiquetaBoton,
  firmaError,
  limpiarTexto,
  mensajeDeError,
  navegadorCorto,
  pantallaDeRuta,
  pilaCorta,
} from './diagnostico.util';

let instancia: DiagnosticoService | null = null;

/**
 * Cuenta una acción del negocio (cobro, alta de producto, importación…) sin inyectar nada.
 * Si Diagnóstico no arrancó (pruebas, portal), no hace nada.
 */
export function contarAccion(nombre: string, cuantas = 1): void {
  try {
    instancia?.registrarAccion(nombre, cuantas);
  } catch {
    /* nunca interrumpir la operación */
  }
}

/** Cada cuánto se mandan los contadores de uso (una sola escritura). */
const INTERVALO_USO_MS = 60_000;
const MAX_PASOS = 8;

/**
 * Spec 134 — registra errores y uso del panel en `Katzen/Diagnostico`.
 * - Errores: `Errores/{día}/{id}` (uno por error, sin datos de clientes, con límite por sesión).
 * - Uso: `Uso/{día}/pantallas|acciones|usuarios` con contadores que se suman.
 * Solo en `/admin` y con sesión. NUNCA lanza: si no puede escribir, lo deja pasar en silencio.
 */
@Injectable({ providedIn: 'root' })
export class DiagnosticoService implements OnDestroy {
  private readonly limitador = new LimitadorErrores();
  private pasos: string[] = [];
  private pendientes = new Map<string, number>();
  private usuarioId = '';
  private usuarioNombre = '';
  private iniciado = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private subs = new Subscription();
  private readonly alClic = (ev: Event) => this.registrarClic(ev);
  private readonly alOcultar = () => {
    if (document.visibilityState === 'hidden') void this.enviarUso();
  };
  private readonly alRechazo = (ev: PromiseRejectionEvent) => this.reportarError(ev.reason, 'promesa');

  constructor(
    private readonly db: AngularFireDatabase,
    private readonly afAuth: AngularFireAuth,
    private readonly router: Router,
    private readonly zone: NgZone
  ) {}

  /** Se llama una vez al arrancar la app. */
  iniciar(): void {
    if (this.iniciado || typeof window === 'undefined') return;
    this.iniciado = true;
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- una sola instancia (providedIn root) para contarAccion()
    instancia = this;
    ErrorMessagesService.alMostrarError = (error, contexto) => {
      this.reportarError(error, 'mostrado', contexto);
    };
    this.subs.add(
      this.afAuth.authState.subscribe((u) => {
        this.usuarioId = u?.uid || '';
        this.usuarioNombre = limpiarTexto(u?.displayName || (u?.email || '').split('@')[0] || '', 40);
      })
    );
    this.subs.add(
      this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
        const pantalla = pantallaDeRuta(e.urlAfterRedirects);
        this.agregarPaso(`→ ${pantalla}`);
        if (this.activo()) this.contar(`pantallas/${claveSegura(pantalla)}`);
      })
    );
    this.zone.runOutsideAngular(() => {
      document.addEventListener('click', this.alClic, { capture: true, passive: true });
      document.addEventListener('visibilitychange', this.alOcultar);
      window.addEventListener('unhandledrejection', this.alRechazo);
      this.timer = setInterval(() => void this.enviarUso(), INTERVALO_USO_MS);
    });
  }

  ngOnDestroy(): void {
    if (instancia === this) instancia = null;
    ErrorMessagesService.alMostrarError = null;
    this.subs.unsubscribe();
    if (this.timer) clearInterval(this.timer);
    document.removeEventListener('click', this.alClic, { capture: true } as EventListenerOptions);
    document.removeEventListener('visibilitychange', this.alOcultar);
    window.removeEventListener('unhandledrejection', this.alRechazo);
  }

  /** Acción de negocio que vale la pena contar (cobro, alta, importación…). */
  registrarAccion(nombre: string, cuantas = 1): void {
    if (!this.activo()) return;
    this.agregarPaso(`★ ${nombre}`);
    this.contar(`acciones/negocio~${claveSegura(nombre)}`, cuantas);
  }

  /**
   * Guarda un error. `mostrado` = el que vio la persona en un aviso; `no_controlado` = el que se
   * escapó. Devuelve el registro (para pruebas) o null si no se guardó.
   */
  reportarError(error: unknown, tipo: TipoError = 'no_controlado', contexto?: string): ErrorDiagnostico | null {
    try {
      const crudo = mensajeDeError(error);
      const pila = pilaCorta(error);
      if (esRuido(crudo, pila)) return null;
      const mensaje = limpiarTexto(contexto ? `${contexto}: ${crudo}` : crudo);
      const firma = firmaError(mensaje, pila);
      if (!this.activo() || !this.limitador.permitir(firma)) return null;
      const registro: ErrorDiagnostico = {
        tipo: esErrorDeVersion(crudo) ? 'version' : tipo,
        mensaje,
        firma,
        ...(pila ? { pila } : {}),
        pantalla: pantallaDeRuta(this.rutaActual()),
        pasos: [...this.pasos],
        usuario: this.usuarioNombre || this.usuarioId || 'sin sesión',
        navegador: navegadorCorto(navigator.userAgent),
        version: this.version(),
        fecha: new Date().toISOString(),
      };
      const id = this.db.createPushId();
      void this.db.database
        .ref(`${RUTA_DIAGNOSTICO}/Errores/${diaLocal()}/${id}`)
        .set(registro)
        .catch(() => undefined);
      return registro;
    } catch {
      return null;
    }
  }

  /** Manda los contadores acumulados en una sola escritura. */
  async enviarUso(): Promise<void> {
    if (!this.pendientes.size || !this.usuarioId) return;
    const dia = diaLocal();
    const updates: Record<string, unknown> = {};
    for (const [ruta, n] of this.pendientes) {
      updates[`${RUTA_DIAGNOSTICO}/Uso/${dia}/${ruta}`] = firebase.database.ServerValue.increment(n);
    }
    updates[`${RUTA_DIAGNOSTICO}/Uso/${dia}/usuarios/${claveSegura(this.usuarioNombre || this.usuarioId, 60)}`] = firebase.database.ServerValue.increment(1);
    const enviados = new Map(this.pendientes);
    this.pendientes.clear();
    try {
      await this.db.database.ref().update(updates);
    } catch {
      // Sin red o sin permiso: se reintenta con el siguiente envío.
      for (const [ruta, n] of enviados) this.pendientes.set(ruta, (this.pendientes.get(ruta) || 0) + n);
    }
  }

  /** Para pruebas y para la pantalla de Diagnóstico. */
  get pasosRecientes(): string[] {
    return [...this.pasos];
  }

  /** Ruta actual del navegador (separada para poder probarla). */
  rutaActual(): string {
    return typeof location !== 'undefined' ? location.pathname : '';
  }

  private activo(): boolean {
    const ruta = this.rutaActual();
    return !!this.usuarioId && ruta.startsWith('/admin') && !ruta.startsWith('/admin/login');
  }

  private contar(ruta: string, n = 1): void {
    this.pendientes.set(ruta, (this.pendientes.get(ruta) || 0) + n);
  }

  private agregarPaso(paso: string): void {
    this.pasos.push(paso);
    if (this.pasos.length > MAX_PASOS) this.pasos.shift();
  }

  private registrarClic(ev: Event): void {
    try {
      const el = (ev.target as Element | null)?.closest?.('button, a, [role="button"], mat-chip-option, .mat-mdc-menu-item');
      if (!el) return;
      const icono = el.querySelector('mat-icon')?.textContent || '';
      const texto = (el.textContent || '').replace(icono, '');
      const etiqueta = etiquetaBoton(texto, el.getAttribute('aria-label') || el.getAttribute('mattooltip'), icono);
      if (!etiqueta) return;
      const pantalla = pantallaDeRuta(this.rutaActual());
      this.agregarPaso(`• ${etiqueta}`);
      if (this.activo()) this.contar(`acciones/${claveSegura(pantalla)}~${claveSegura(etiqueta, 50)}`);
    } catch {
      /* nunca interrumpir el clic */
    }
  }

  /** Nombre del archivo principal publicado: cambia con cada versión. */
  private version(): string {
    const src = Array.from(document.scripts)
      .map((s) => s.src)
      .find((s) => /\/main[.-][\w]+\.js/.test(s));
    return src ? src.split('/').pop()!.replace(/\.js$/, '') : 'local';
  }
}
