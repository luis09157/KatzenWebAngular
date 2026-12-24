/** Spec 135 — textos del encabezado de Hoy (interfaz 2027). Funciones puras. */

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «Miércoles 23 de diciembre». */
export function fechaLargaHoy(d: Date = new Date()): string {
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}

/** Una línea con lo que falta del día. */
export function resumenDelDia(pendientes: number, porCobrar: number): string {
  const p = Math.max(0, pendientes | 0);
  const c = Math.max(0, porCobrar | 0);
  if (!p && !c) return 'Todo al día. Si llega alguien, usa «Llegó un paciente».';
  const partes: string[] = [];
  if (p) partes.push(p === 1 ? '1 pendiente para hoy' : `${p} pendientes para hoy`);
  if (c) partes.push(c === 1 ? '1 por cobrar' : `${c} por cobrar`);
  return `Hay ${partes.join(' y ')}.`;
}

/** Inicial para el cuadrito de color de cada fila. */
export function inicialDe(nombre: string | null | undefined): string {
  const t = String(nombre || '').trim();
  return t ? t.charAt(0).toUpperCase() : '?';
}
