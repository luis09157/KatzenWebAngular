/**
 * Spec 134 — Diagnóstico: qué falla y qué se usa. Funciones puras (sin Firebase ni Angular).
 *
 * Nada de datos de clientes: los mensajes se limpian de correos, teléfonos y números largos, las
 * rutas pierden sus ids y las pilas se recortan.
 */

export const RUTA_DIAGNOSTICO = 'Katzen/Diagnostico';

export type TipoError = 'no_controlado' | 'mostrado' | 'promesa' | 'version';

export interface ErrorDiagnostico {
  tipo: TipoError;
  mensaje: string;
  /** Firma corta para agrupar el mismo error. */
  firma: string;
  pila?: string;
  pantalla: string;
  /** Lo último que hizo la persona antes del error (pantallas y botones). */
  pasos: string[];
  usuario: string;
  navegador: string;
  version: string;
  fecha: string;
}

const MAX_MENSAJE = 300;
const MAX_PILA = 1500;

/** Quita correos, teléfonos, números largos y tokens del texto. */
export function limpiarTexto(texto: unknown, max = MAX_MENSAJE): string {
  let t = String(texto ?? '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[correo]')
    .replace(/\b(?:eyJ[\w-]+\.){1,2}[\w-]+/g, '[token]')
    .replace(/([?&][\w-]+=)[^&\s)]+/g, '$1…')
    .replace(/\+?\d[\d\s-]{8,}\d/g, '[número]')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > max) t = `${t.slice(0, max - 1)}…`;
  return t;
}

/** Texto del error, aunque venga como objeto raro (Firebase, HttpErrorResponse, string). */
export function mensajeDeError(error: unknown): string {
  if (error == null) return 'Error sin detalle';
  if (typeof error === 'string') return error;
  const e = error as { message?: unknown; code?: unknown; reason?: unknown; rejection?: unknown; name?: unknown };
  if (e.rejection) return mensajeDeError(e.rejection);
  if (e.reason) return mensajeDeError(e.reason);
  const msg = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : '';
  if (msg && code && !msg.includes(code)) return `${code}: ${msg}`;
  if (msg) return msg;
  if (code) return code;
  try {
    return JSON.stringify(error).slice(0, MAX_MENSAJE);
  } catch {
    return String(error);
  }
}

/** Primeras líneas útiles de la pila, sin parámetros de URL. */
export function pilaCorta(error: unknown): string | undefined {
  const stack = (error as { stack?: unknown; rejection?: { stack?: unknown } })?.stack ?? (error as { rejection?: { stack?: unknown } })?.rejection?.stack;
  if (typeof stack !== 'string' || !stack.trim()) return undefined;
  const lineas = stack
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/zone\.js|polyfills|node_modules\/zone/.test(l))
    .slice(0, 8)
    .join('\n');
  return limpiarTexto(lineas, MAX_PILA).replace(/ at /g, '\nat ');
}

/** Ruta sin ids ni parámetros: «/admin/paciente/-Nx3abc/historial?tab=2» → «/admin/paciente/:id/historial». */
export function pantallaDeRuta(url: string): string {
  const sinQuery = String(url || '/').split(/[?#]/)[0] || '/';
  const partes = sinQuery
    .split('/')
    .map((p) => (/^-?[A-Za-z0-9_-]{15,}$/.test(p) || /\d{3,}/.test(p) ? ':id' : p));
  return partes.join('/') || '/';
}

/** Clave válida para RTDB (sin . # $ [ ] /), corta. */
export function claveSegura(texto: string, max = 80): string {
  const t = String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.#$[\]/]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[^\w:@+~-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return (t || 'raiz').slice(0, max);
}

/** Firma estable para agrupar: mensaje sin números ni comillas + primera línea de la pila. */
export function firmaError(mensaje: string, pila?: string): string {
  const base = `${mensaje}`.replace(/\d+/g, '#').replace(/["'«»`][^"'«»`]*["'«»`]/g, '"…"').slice(0, 120);
  const linea = (pila || '').split('\n').find((l) => /at /.test(l)) || '';
  const lugar = linea.replace(/:\d+:\d+\)?$/, '').replace(/https?:\/\/[^/]+\//, '').slice(0, 80);
  let h = 0;
  const s = `${base}|${lugar}`;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return `e${(h >>> 0).toString(36)}`;
}

/** Tras publicar una versión nueva, los pedazos viejos de la página ya no existen. */
export function esErrorDeVersion(mensaje: string): boolean {
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(mensaje);
}

/** Errores que no son del sistema (extensiones del navegador, avisos de ResizeObserver, red caída). */
export function esRuido(mensaje: string, pila?: string): boolean {
  if (/ResizeObserver loop|Script error\.?$|^null$|NG0100/.test(mensaje)) return true;
  if (/chrome-extension:|moz-extension:|safari-extension:/.test(pila || '')) return true;
  return false;
}

/** Navegador en pocas palabras (sin la cadena completa del user agent). */
export function navegadorCorto(ua: string): string {
  const u = String(ua || '');
  const so = /iPhone|iPad/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'Otro';
  const nav = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Otro';
  const ver = (/(?:Edg|OPR|Chrome|Firefox|Version)\/(\d+)/.exec(u) || [])[1] || '';
  const movil = /Mobi|Android|iPhone/.test(u) ? ' · celular' : '';
  return `${nav}${ver ? ' ' + ver : ''} · ${so}${movil}`;
}

/** Etiqueta corta de un botón para contar su uso (texto visible o aria-label). */
export function etiquetaBoton(texto: string | null | undefined, ariaLabel?: string | null, icono?: string | null): string {
  const limpio = (v: string | null | undefined) =>
    String(v || '')
      .replace(/\b(?:more_vert|close|add|edit|delete|search|download|upload_file|save|arrow_back|check)\b/g, '')
      .replace(/\d+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const t = limpio(ariaLabel) || limpio(texto) || limpio(icono);
  if (!t || t.length > 40) return '';
  return t;
}

/** Día local aaaa-mm-dd. */
export function diaLocal(fecha: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}`;
}

/** ¿Ya se reportó este error hace poco? (para no llenar la base con el mismo error en bucle). */
export class LimitadorErrores {
  private vistos = new Map<string, number>();
  private total = 0;

  constructor(
    private readonly maxPorSesion = 25,
    private readonly ventanaMs = 5 * 60_000
  ) {}

  permitir(firma: string, ahora = Date.now()): boolean {
    if (this.total >= this.maxPorSesion) return false;
    const ultimo = this.vistos.get(firma);
    if (ultimo !== undefined && ahora - ultimo < this.ventanaMs) return false;
    this.vistos.set(firma, ahora);
    this.total++;
    return true;
  }
}

// ---------- Lectura para la pantalla de Diagnóstico ----------

export interface GrupoError {
  firma: string;
  mensaje: string;
  tipo: TipoError;
  veces: number;
  usuarios: number;
  pantallas: string[];
  primera: string;
  ultima: string;
  ejemplo: ErrorDiagnostico;
}

/** Agrupa errores por firma, el más frecuente primero. */
export function agruparErrores(errores: ErrorDiagnostico[]): GrupoError[] {
  const grupos = new Map<string, GrupoError & { _u: Set<string>; _p: Set<string> }>();
  for (const e of errores) {
    if (!e?.firma) continue;
    let g = grupos.get(e.firma);
    if (!g) {
      g = { firma: e.firma, mensaje: e.mensaje, tipo: e.tipo, veces: 0, usuarios: 0, pantallas: [], primera: e.fecha, ultima: e.fecha, ejemplo: e, _u: new Set(), _p: new Set() };
      grupos.set(e.firma, g);
    }
    g.veces++;
    g._u.add(e.usuario);
    g._p.add(e.pantalla);
    if (e.fecha < g.primera) g.primera = e.fecha;
    if (e.fecha > g.ultima) {
      g.ultima = e.fecha;
      g.ejemplo = e;
    }
  }
  return [...grupos.values()]
    .map(({ _u, _p, ...g }) => ({ ...g, usuarios: _u.size, pantallas: [..._p].sort() }))
    .sort((a, b) => b.veces - a.veces || b.ultima.localeCompare(a.ultima));
}

export interface UsoDia {
  pantallas?: Record<string, number>;
  acciones?: Record<string, number>;
  usuarios?: Record<string, number>;
}

export interface RenglonUso {
  clave: string;
  total: number;
  porDia: Record<string, number>;
}

/** Suma el uso de varios días: pantallas o acciones, de más a menos usadas. */
export function sumarUso(dias: Record<string, UsoDia>, campo: 'pantallas' | 'acciones'): RenglonUso[] {
  const m = new Map<string, RenglonUso>();
  for (const [dia, uso] of Object.entries(dias || {})) {
    for (const [clave, n] of Object.entries(uso?.[campo] || {})) {
      const r = m.get(clave) || { clave, total: 0, porDia: {} };
      r.total += Number(n) || 0;
      r.porDia[dia] = (r.porDia[dia] || 0) + (Number(n) || 0);
      m.set(clave, r);
    }
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.clave.localeCompare(b.clave));
}

/** Personas distintas que usaron el sistema en esos días. */
export function personasActivas(dias: Record<string, UsoDia>): number {
  const s = new Set<string>();
  for (const uso of Object.values(dias || {})) for (const u of Object.keys(uso?.usuarios || {})) s.add(u);
  return s.size;
}

/** Nombre legible de una pantalla a partir de su ruta. */
export function nombrePantalla(clave: string): string {
  const ruta = `/${clave.replace(/^\/+/, '').replace(/_/g, '/')}`;
  const nombres: Array<[RegExp, string]> = [
    [/\/admin\/inicio/, 'Hoy'],
    [/\/admin\/visitas/, 'Cobrar / tickets'],
    [/\/admin\/inventario\/productos/, 'Inventario · productos'],
    [/\/admin\/inventario\/movimientos/, 'Inventario · movimientos'],
    [/\/admin\/inventario\/ordenes/, 'Inventario · órdenes de compra'],
    [/\/admin\/inventario\/alertas/, 'Inventario · alertas'],
    [/\/admin\/inventario\/reportes/, 'Inventario · reportes'],
    [/\/admin\/inventario\/proveedores/, 'Inventario · proveedores'],
    [/\/admin\/inventario/, 'Inventario'],
    [/\/admin\/finanzas/, 'Finanzas'],
    [/\/admin\/citas/, 'Citas'],
    [/\/admin\/banios/, 'Peluquería'],
    [/\/admin\/pension/, 'Pensión'],
    [/\/admin\/vacunas/, 'Vacunas'],
    [/\/admin\/historiales/, 'Consultas'],
    [/\/admin\/recordatorios/, 'Recordatorios'],
    [/\/admin\/clientes/, 'Clientes'],
    [/\/admin\/paciente/, 'Pacientes'],
    [/\/admin\/pacientes-admin/, 'Pacientes'],
    [/\/admin\/usuarios/, 'Personal'],
    [/\/admin\/configuracion\/diagnostico/, 'Diagnóstico'],
    [/\/admin\/configuracion/, 'Configuración'],
    [/\/admin\/consentimientos/, 'Consentimientos'],
    [/\/admin\/servicios-clinica/, 'Servicios'],
    [/\/admin\/contactos-web/, 'Contactos web'],
  ];
  for (const [re, n] of nombres) if (re.test(ruta)) return n;
  return ruta;
}

/** «admin_inventario_productos~Importar_contar» → { pantalla: 'Inventario · productos', boton: 'Importar contar' }. */
export function leerClaveAccion(clave: string): { pantalla: string; boton: string; negocio: boolean } {
  const [izq, der] = clave.includes('~') ? clave.split('~', 2) : ['', clave];
  const negocio = izq === 'negocio';
  return { pantalla: negocio ? 'Negocio' : izq ? nombrePantalla(izq) : '—', boton: (der || '').replace(/_/g, ' '), negocio };
}
