/**
 * Spec 143 — Peluquería por peluquera («mesas»).
 * Acomoda los baños de HOY como trabajan en la clínica: cada peluquera ve la mascota que tiene en la
 * mesa y quién sigue; aparte, lo que está listo para entregar y lo que no tiene peluquera.
 * Solo ordena filas que ya trae el listado: no lee ni escribe en la base.
 */

export interface FilaMesa {
  id?: string;
  estado?: string;
  pagado?: boolean;
  visitaId?: string;
  cajaMovimientoId?: string;
  fecha_banio_iso?: string;
  hora_orden?: string;
  peluquero_id?: string;
  peluquero?: string;
  tiempo_inicio?: string;
  duracion_estimada?: number;
  precio_total?: number;
  /** Spec 143 — aditivo: cuándo dijeron que ya llegó la mascota (ms). */
  llegada_at?: number;
  /** Spec 143 — aditivo: cuándo se avisó al dueño que está lista (ms). */
  avisado_at?: number;
  [k: string]: unknown;
}

export interface MesaPeluquera<T> {
  clave: string;
  nombre: string;
  iniciales: string;
  enMesa: T[];
  sigue: T[];
  /** Servicios del día de esta peluquera (sin cancelados). */
  total: number;
  /** Hora aproximada («1:30 PM») en que se desocupa, si se puede calcular. */
  libreA: string | null;
}

export interface VistaMesas<T> {
  mesas: MesaPeluquera<T>[];
  paraEntregar: T[];
  sinPeluquera: T[];
  entregados: T[];
  kpis: {
    enMesa: number;
    esperando: number;
    paraEntregar: number;
    sinAvisar: number;
    cobrado: number;
    agendado: number;
  };
}

const SIN_NOMBRE = new Set(['', 'n/p', 'sin asignar']);

export function yaEntregado(f: FilaMesa): boolean {
  return !!(f?.pagado || f?.visitaId || f?.cajaMovimientoId);
}

function nombrePeluquera(f: FilaMesa): string {
  const n = String(f?.peluquero || '').trim();
  return SIN_NOMBRE.has(n.toLowerCase()) ? '' : n;
}

export function tienePeluquera(f: FilaMesa): boolean {
  return !!String(f?.peluquero_id || '').trim() || !!nombrePeluquera(f);
}

export function iniciales(nombre: string): string {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes[1]?.[0] || '')).toUpperCase();
}

function porHora<T extends FilaMesa>(a: T, b: T): number {
  return String(a.hora_orden || '').localeCompare(String(b.hora_orden || ''));
}

/** Minutos que lleva en la mesa (0 si no ha empezado o no hay hora de inicio). */
export function minutosEnMesa(f: FilaMesa, ahora: Date = new Date()): number {
  const ini = Date.parse(String(f?.tiempo_inicio || ''));
  if (!Number.isFinite(ini)) return 0;
  return Math.max(0, Math.round((ahora.getTime() - ini) / 60000));
}

/** Duración esperada en minutos (60 si no la capturaron). */
export function duracionEsperada(f: FilaMesa): number {
  const d = Number(f?.duracion_estimada);
  return d > 0 ? d : 60;
}

/** 0–100 para la barra de avance. */
export function avanceMesa(f: FilaMesa, ahora: Date = new Date()): number {
  return Math.min(100, Math.round((minutosEnMesa(f, ahora) / duracionEsperada(f)) * 100));
}

/** «1:30 PM», igual que las horas del resto del listado. */
function hhmm(d: Date): string {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Hora aproximada en que termina el que está en la mesa. */
export function terminaAprox(f: FilaMesa, ahora: Date = new Date()): string | null {
  const ini = Date.parse(String(f?.tiempo_inicio || ''));
  if (!Number.isFinite(ini)) return null;
  const fin = Math.max(ini + duracionEsperada(f) * 60000, ahora.getTime());
  return hhmm(new Date(fin));
}

export function vistaMesas<T extends FilaMesa>(filas: T[], hoyIso: string, ahora: Date = new Date()): VistaMesas<T> {
  const deHoy = (filas || []).filter(
    (f) => String(f?.fecha_banio_iso || '').slice(0, 10) === hoyIso && String(f?.estado || '') !== 'cancelado'
  );
  const mesasPorClave = new Map<string, MesaPeluquera<T>>();
  const paraEntregar: T[] = [];
  const sinPeluquera: T[] = [];
  const entregados: T[] = [];

  const mesaDe = (f: T): MesaPeluquera<T> => {
    const nombre = nombrePeluquera(f) || 'Peluquera';
    const clave = String(f.peluquero_id || '').trim() || nombre.toLowerCase();
    let m = mesasPorClave.get(clave);
    if (!m) {
      m = { clave, nombre, iniciales: iniciales(nombre), enMesa: [], sigue: [], total: 0, libreA: null };
      mesasPorClave.set(clave, m);
    }
    return m;
  };

  for (const f of deHoy) {
    if (yaEntregado(f)) {
      entregados.push(f);
      if (tienePeluquera(f)) mesaDe(f).total++;
      continue;
    }
    const estado = String(f.estado || '');
    if (estado === 'completado') {
      paraEntregar.push(f);
      if (tienePeluquera(f)) mesaDe(f).total++;
      continue;
    }
    if (!tienePeluquera(f)) {
      sinPeluquera.push(f);
      continue;
    }
    const m = mesaDe(f);
    m.total++;
    if (estado === 'en_proceso') m.enMesa.push(f);
    else m.sigue.push(f);
  }

  const mesas = [...mesasPorClave.values()].filter((m) => m.enMesa.length || m.sigue.length || m.total);
  for (const m of mesas) {
    m.enMesa.sort(porHora);
    // Los que ya llegaron van primero; luego por hora.
    m.sigue.sort((a, b) => Number(!!b.llegada_at) - Number(!!a.llegada_at) || porHora(a, b));
    m.libreA = calcularLibreA(m, ahora);
  }
  mesas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  paraEntregar.sort((a, b) => Number(!!a.avisado_at) - Number(!!b.avisado_at) || porHora(a, b));
  sinPeluquera.sort(porHora);
  entregados.sort(porHora);

  const suma = (xs: T[]) => xs.reduce((s, f) => s + (Number(f.precio_total) || 0), 0);
  const pendientes = mesas.flatMap((m) => m.sigue);
  return {
    mesas,
    paraEntregar,
    sinPeluquera,
    entregados,
    kpis: {
      enMesa: mesas.reduce((s, m) => s + m.enMesa.length, 0),
      esperando: pendientes.filter((f) => !!f.llegada_at).length,
      paraEntregar: paraEntregar.length,
      sinAvisar: paraEntregar.filter((f) => !f.avisado_at).length,
      cobrado: suma(entregados.filter((f) => !!f.pagado)),
      agendado: suma(deHoy),
    },
  };
}

function calcularLibreA<T extends FilaMesa>(m: MesaPeluquera<T>, ahora: Date): string | null {
  if (!m.enMesa.length && !m.sigue.length) return null;
  let t = ahora.getTime();
  for (const f of m.enMesa) {
    const ini = Date.parse(String(f.tiempo_inicio || ''));
    const fin = Number.isFinite(ini) ? ini + duracionEsperada(f) * 60000 : t + duracionEsperada(f) * 60000;
    t = Math.max(t, fin);
  }
  for (const f of m.sigue) t += duracionEsperada(f) * 60000;
  return hhmm(new Date(t));
}

/** Mensaje de WhatsApp «ya está lista». */
export function mensajeListoWhatsapp(nombreDueno: string, nombreMascota: string): string {
  const saludo = nombreDueno ? `Hola ${nombreDueno.split(/\s+/)[0]}` : 'Hola';
  const mascota = nombreMascota || 'tu mascota';
  return `${saludo}, ${mascota} ya está lista y guapa 🐾. Puedes pasar por ella cuando gustes a KATZEN, Blvd. Acapulco 611. ¡Gracias!`;
}

/** «hace 25 min» / «hace 1 h 10 min». */
export function haceCuanto(ms: number | undefined, ahora: Date = new Date()): string {
  if (!ms) return '';
  const min = Math.max(0, Math.round((ahora.getTime() - ms) / 60000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `hace ${h} h ${r} min` : `hace ${h} h`;
}
