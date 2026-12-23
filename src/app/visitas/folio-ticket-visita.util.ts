/**
 * Spec 071 — folio de ticket de visita (aditivo).
 * Formato: KV-YYYYMMDD-NNN (secuencia del día, no el UUID).
 */

const FOLIO_RE = /^KV-(\d{8})-(\d{1,4})$/i;

export function ymdDesdeFechaIso(fecha: string | null | undefined): string {
  const f = String(fecha || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f);
  if (!m) return '';
  return `${m[1]}${m[2]}${m[3]}`;
}

export function siguienteFolioTicketDia(
  fecha: string,
  foliosExistentes: Array<string | null | undefined> | null | undefined
): string {
  const ymd = ymdDesdeFechaIso(fecha);
  if (!ymd) return '';
  return folioTicketDesdeNumero(ymd, maxFolioDelDia(ymd, foliosExistentes) + 1);
}

/** Número más alto ya usado ese día (0 si ninguno). */
export function maxFolioDelDia(
  ymd: string,
  foliosExistentes: Array<string | null | undefined> | null | undefined
): number {
  let max = 0;
  for (const raw of foliosExistentes || []) {
    const m = FOLIO_RE.exec(String(raw || '').trim());
    if (!m || m[1] !== ymd) continue;
    const n = parseInt(m[2], 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

export function folioTicketDesdeNumero(ymd: string, n: number): string {
  return `KV-${ymd}-${String(n).padStart(3, '0')}`;
}

/**
 * Spec 124 — contador de folios por día (`Katzen/Caja/FoliosTicket/{YYYYMMDD}`), dentro de una
 * transacción: dos cobros al mismo tiempo ya no sacan el mismo folio. `semilla` = folio más alto
 * que ya existía ese día (tickets de antes del contador).
 */
export function siguienteContadorFolio(actual: unknown, semilla: number): number {
  const n = Number(actual);
  return Math.max(Number.isFinite(n) && n > 0 ? Math.floor(n) : 0, Math.max(0, Math.floor(semilla) || 0)) + 1;
}

/** Folio persistido o vacío (el WhatsApp/print cae al folio corto del id). */
export function folioVisibleTicket(folio: string | null | undefined): string {
  return String(folio || '').trim();
}

/**
 * Spec 132 — formas en que un ticket pudo guardar ese día: `2026-12-23` y, los viejos, `23/12/2026`
 * (con o sin ceros). Sirven de prefijo para buscar por `fecha`.
 */
export function prefijosFechaGuardada(fechaIso: string): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fechaIso || ''));
  if (!m) return [];
  const [, y, mes, d] = m;
  return [...new Set([`${y}-${mes}-${d}`, `${d}/${mes}/${y}`, `${Number(d)}/${Number(mes)}/${y}`])];
}
