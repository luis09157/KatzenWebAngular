/**
 * Spec 139 — lotes por producto (FEFO: primero caduca, primero sale).
 * Ruta aditiva: Katzen/Inventario/Lotes/{productoId}/{loteId}. El stock del producto sigue siendo la
 * fuente de verdad de existencias; los lotes dicen cuánto queda de cada caducidad.
 */
import { redondearCantidad } from './inventario-unidades.util';

export interface LoteProducto {
  id: string;
  producto_id: string;
  numero_lote: string;
  fecha_caducidad: string; // AAAA-MM-DD o ''
  cantidad_inicial: number;
  cantidad_actual: number;
  proveedor_id?: string;
  numero_factura?: string;
  movimiento_id?: string;
  fecha_ingreso: string;
  activo: boolean;
}

/** Spec 156 — cuánto salió de cada lote en un movimiento. */
export interface LoteTomado {
  id: string;
  cantidad: number;
}

export function fechaCaducidadIso(valor: unknown): string {
  if (!valor) return '';
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return '';
    const m = String(valor.getMonth() + 1).padStart(2, '0');
    const d = String(valor.getDate()).padStart(2, '0');
    return `${valor.getFullYear()}-${m}-${d}`;
  }
  const s = String(valor).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const mx = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mx) return `${mx[3]}-${mx[2].padStart(2, '0')}-${mx[1].padStart(2, '0')}`;
  return '';
}

/** Lotes con existencia, en orden de salida: primero el que caduca antes; sin fecha al final. */
export function ordenFefo<T extends Pick<LoteProducto, 'fecha_caducidad' | 'cantidad_actual' | 'activo' | 'fecha_ingreso'>>(
  lotes: T[],
): T[] {
  return (lotes || [])
    .filter((l) => l && l.activo !== false && Number(l.cantidad_actual) > 0)
    .sort((a, b) => {
      const fa = a.fecha_caducidad || '9999-99-99';
      const fb = b.fecha_caducidad || '9999-99-99';
      if (fa !== fb) return fa.localeCompare(fb);
      return String(a.fecha_ingreso || '').localeCompare(String(b.fecha_ingreso || ''));
    });
}

/** Caducidad más próxima entre los lotes con existencia ('' si ninguno tiene fecha). */
export function caducidadMasProxima(lotes: LoteProducto[]): { fecha: string; lote: string } {
  const con = ordenFefo(lotes).filter((l) => !!l.fecha_caducidad);
  return con.length ? { fecha: con[0].fecha_caducidad, lote: con[0].numero_lote || '' } : { fecha: '', lote: '' };
}

/**
 * Reparte una salida entre lotes (FEFO). Devuelve cuánto queda en cada lote tocado y lo que no
 * alcanzó a cubrirse con lotes (existencias antiguas sin lote).
 */
export function consumirFefo(
  lotes: LoteProducto[],
  cantidad: number,
): { cambios: { id: string; cantidad_actual: number; tomado: number }[]; sinLote: number } {
  let falta = redondearCantidad(cantidad);
  const cambios: { id: string; cantidad_actual: number; tomado: number }[] = [];
  for (const l of ordenFefo(lotes)) {
    if (falta <= 0) break;
    const tomado = Math.min(Number(l.cantidad_actual), falta);
    falta = redondearCantidad(falta - tomado);
    cambios.push({ id: l.id, cantidad_actual: redondearCantidad(Number(l.cantidad_actual) - tomado), tomado: redondearCantidad(tomado) });
  }
  return { cambios, sinLote: Math.max(0, falta) };
}

/** Junta en una sola fila lo que salió del mismo lote (dos líneas del ticket con el mismo producto). */
export function sumarLotes(tomados: LoteTomado[]): LoteTomado[] {
  const porId = new Map<string, number>();
  for (const t of tomados) porId.set(t.id, redondearCantidad((porId.get(t.id) || 0) + Number(t.cantidad)));
  return [...porId].map(([id, cantidad]) => ({ id, cantidad }));
}
