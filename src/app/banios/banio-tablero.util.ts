/**
 * Spec 138 — tablero de peluquería del día: las tarjetas pasan de columna según el estado del baño.
 * Solo acomoda filas que ya trae el listado; no lee ni escribe en la base.
 */
export type ColumnaTablero = 'por_llegar' | 'bañando' | 'listo' | 'entregado';

export interface FilaTablero {
  estado?: string;
  pagado?: boolean;
  visitaId?: string;
  cajaMovimientoId?: string;
  fecha_banio_iso?: string;
  hora_orden?: string;
  [k: string]: unknown;
}

export interface ColumnaTableroVista<T> {
  id: ColumnaTablero;
  titulo: string;
  color: string;
  filas: T[];
}

export function columnaDeBanio(f: FilaTablero): ColumnaTablero | null {
  const e = String(f?.estado || '').toLowerCase();
  if (e === 'cancelado') return null;
  if (f?.pagado || f?.visitaId || f?.cajaMovimientoId) return 'entregado';
  if (e === 'completado') return 'listo';
  if (e === 'en_proceso') return 'bañando';
  return 'por_llegar';
}

export function tableroPeluqueria<T extends FilaTablero>(filas: T[], hoyIso: string): ColumnaTableroVista<T>[] {
  const cols: ColumnaTableroVista<T>[] = [
    { id: 'por_llegar', titulo: 'Por llegar', color: '#94A3B8', filas: [] },
    { id: 'bañando', titulo: 'Bañando / secando', color: '#2563EB', filas: [] },
    { id: 'listo', titulo: 'Listo para entregar', color: '#16A34A', filas: [] },
    { id: 'entregado', titulo: 'Entregado', color: '#5D6B6C', filas: [] },
  ];
  const porId = new Map(cols.map((c) => [c.id, c]));
  for (const f of filas || []) {
    if (String(f?.fecha_banio_iso || '').slice(0, 10) !== hoyIso) continue;
    const c = columnaDeBanio(f);
    if (c) porId.get(c)!.filas.push(f);
  }
  for (const c of cols) c.filas.sort((a, b) => String(a.hora_orden || '').localeCompare(String(b.hora_orden || '')));
  return cols;
}
