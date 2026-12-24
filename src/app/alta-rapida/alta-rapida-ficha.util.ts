/**
 * Spec 145 — «Llegó un paciente»: lo que hay que saber de la mascota antes de atenderla
 * (alergias y vacunas vencidas o por vencer) y las tarjetas de «¿A qué viene hoy?».
 * Sin acceso a la base: recibe lo que ya cargó el diálogo.
 */
import { normalizeAlergias } from '../shared/alergias/alergias.util';

export type MotivoLlegada = 'consulta' | 'vacuna' | 'banio' | 'pension' | 'compra' | 'cita';

export interface TarjetaMotivo {
  id: MotivoLlegada;
  nombre: string;
  ayuda: string;
  icono: string;
  /** Clase de color por área (k27): consulta verde, vacuna morado, peluquería azul, pensión naranja… */
  tono: 'consulta' | 'vacuna' | 'banio' | 'pension' | 'compra' | 'cita';
}

export const MOTIVOS_LLEGADA: TarjetaMotivo[] = [
  { id: 'consulta', nombre: 'Consulta', ayuda: 'Revisión, malestar, control', icono: 'medical_services', tono: 'consulta' },
  { id: 'vacuna', nombre: 'Vacuna', ayuda: 'Aplicar o reforzar', icono: 'vaccines', tono: 'vacuna' },
  { id: 'banio', nombre: 'Baño o corte', ayuda: 'Peluquería', icono: 'spa', tono: 'banio' },
  { id: 'pension', nombre: 'Pensión', ayuda: 'Se queda unos días', icono: 'hotel', tono: 'pension' },
  { id: 'compra', nombre: 'Solo compra', ayuda: 'Producto o alimento', icono: 'shopping_bag', tono: 'compra' },
  { id: 'cita', nombre: 'Agendar otro día', ayuda: 'Cita para después', icono: 'event', tono: 'cita' },
];

export interface VacunaPendiente {
  nombre: string;
  fecha: string;
  /** Días que faltan (negativo = vencida). */
  dias: number;
}

export interface AvisosLlegada {
  alergias: string[];
  vacunas: VacunaPendiente[];
}

function diaIso(v: unknown): string {
  const s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
}

function diasEntre(desde: string, hasta: string): number {
  const a = new Date(`${desde}T12:00:00`).getTime();
  const b = new Date(`${hasta}T12:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

/** Próxima dosis de una vacuna (los registros viejos usan otros nombres de campo). */
export function proximaDosis(v: Record<string, unknown>): string {
  return diaIso(v['proximaAplicacion']) || diaIso(v['proxima_dosis']) || diaIso(v['proximaFecha']) || diaIso(v['proxima_aplicacion']);
}

/**
 * Vacunas que ya vencieron o vencen en los próximos `ventanaDias` (30 por omisión).
 * Si una vacuna se repitió, solo cuenta la aplicación más reciente de ese nombre.
 */
export function vacunasPorVencer(vacunas: Array<Record<string, unknown>>, hoyIso: string, ventanaDias = 30): VacunaPendiente[] {
  const ultimaPorNombre = new Map<string, { aplicada: string; proxima: string; nombre: string }>();
  for (const v of vacunas || []) {
    const nombre = String(v['nombre_vacuna'] || v['nombreVacuna'] || v['vacuna'] || v['nombre'] || 'Vacuna').trim();
    const proxima = proximaDosis(v);
    if (!proxima) continue;
    const aplicada = diaIso(v['fecha_aplicacion']) || diaIso(v['fechaAplicacion']) || diaIso(v['fechaRegistro']) || '';
    const clave = nombre.toLowerCase();
    const previa = ultimaPorNombre.get(clave);
    if (!previa || aplicada > previa.aplicada) ultimaPorNombre.set(clave, { aplicada, proxima, nombre });
  }
  return [...ultimaPorNombre.values()]
    .map((u) => ({ nombre: u.nombre, fecha: u.proxima, dias: diasEntre(hoyIso, u.proxima) }))
    .filter((u) => u.dias <= ventanaDias)
    .sort((a, b) => a.dias - b.dias);
}

export function avisosLlegada(
  paciente: { alergias?: unknown; alergiasTexto?: unknown } | null | undefined,
  vacunas: Array<Record<string, unknown>>,
  hoyIso: string
): AvisosLlegada {
  // «Ninguna», «No», «N/A» no son alergias: no se muestran como alerta.
  const alergias = normalizeAlergias(paciente || null).filter((a) => !/^(ningun[ao]?|no|n\/a|sin alergias?|-+)$/i.test(a.trim()));
  return { alergias, vacunas: vacunasPorVencer(vacunas, hoyIso) };
}

/** «Vence en 12 días», «Vence hoy», «Venció hace 3 días». */
export function textoVacuna(v: VacunaPendiente): string {
  if (v.dias === 0) return `${v.nombre}: vence hoy`;
  if (v.dias > 0) return `${v.nombre}: vence en ${v.dias} ${v.dias === 1 ? 'día' : 'días'}`;
  const d = Math.abs(v.dias);
  return `${v.nombre}: venció hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** El motivo que conviene sugerir: vacuna si hay una vencida o por vencer. */
export function motivoSugerido(avisos: AvisosLlegada): MotivoLlegada | null {
  return avisos.vacunas.length ? 'vacuna' : null;
}
