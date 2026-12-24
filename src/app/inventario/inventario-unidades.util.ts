/**
 * Spec 139 — presentación y contenido: se compra por «frasco» que trae 100 «ml»; la existencia y las
 * salidas van en la unidad de uso (ml), y se permiten fracciones en ml, g, kg, litro, tableta y dosis.
 */
import { UnidadMedida } from '../shared/inventario.models';

export const UNIDADES_FRACCIONABLES: readonly UnidadMedida[] = ['ml', 'gr', 'kg', 'litro', 'tableta', 'dosis'];

/** Evita 0.1 + 0.2 = 0.30000000000000004 en existencias (3 decimales alcanzan para ml y g). */
export function redondearCantidad(n: number): number {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 1000) / 1000;
}

export function permiteDecimales(unidad: string | null | undefined): boolean {
  return UNIDADES_FRACCIONABLES.includes(String(unidad || '') as UnidadMedida);
}

/** Paso del campo numérico según la unidad: 0.5 para tableta, 0.1 para ml/g, 1 para piezas. */
export function pasoCantidad(unidad: string | null | undefined): number {
  const u = String(unidad || '');
  if (u === 'tableta' || u === 'dosis') return 0.5;
  return permiteDecimales(u) ? 0.1 : 1;
}

export function minimoCantidad(unidad: string | null | undefined): number {
  return permiteDecimales(unidad) ? 0.001 : 1;
}

export interface PresentacionProducto {
  unidad_medida?: string;
  unidad_compra?: string;
  contenido_por_unidad?: number | null;
}

/** Contenido válido (> 1) solo si la unidad de compra es distinta a la de uso. */
export function contenidoPorPresentacion(p: PresentacionProducto | null | undefined): number {
  const c = Number(p?.contenido_por_unidad);
  if (!p?.unidad_compra || p.unidad_compra === p.unidad_medida) return 1;
  return Number.isFinite(c) && c > 0 ? c : 1;
}

/** 5 frascos de 100 ml → 500 (en ml). */
export function aUnidadDeUso(cantidad: number, enPresentacion: boolean, p: PresentacionProducto | null | undefined): number {
  return redondearCantidad(enPresentacion ? Number(cantidad) * contenidoPorPresentacion(p) : Number(cantidad));
}

const PLURAL: Record<string, string> = {
  unidad: 'unidades',
  tableta: 'tabletas',
  capsula: 'cápsulas',
  frasco: 'frascos',
  dosis: 'dosis',
  ml: 'ml',
  gr: 'g',
  kg: 'kg',
  litro: 'litros',
  caja: 'cajas',
  paquete: 'paquetes',
  ampolleta: 'ampolletas',
  bolsa: 'bolsas',
  pieza: 'piezas',
  sobre: 'sobres',
};

export function nombreUnidad(unidad: string | null | undefined, cantidad = 2): string {
  const u = String(unidad || 'unidad');
  if (cantidad === 1) return u === 'gr' ? 'g' : u;
  return PLURAL[u] || u;
}

function formatoNumero(n: number): string {
  const r = redondearCantidad(n);
  return Number.isInteger(r) ? String(r) : r.toLocaleString('es-MX', { maximumFractionDigits: 3 });
}

/** «500 ml · 5 frascos» o «2.5 frascos» → texto claro para listas y tarjetas. */
export function textoExistencia(stock: number | null | undefined, p: PresentacionProducto | null | undefined): string {
  const s = redondearCantidad(Number(stock) || 0);
  const base = `${formatoNumero(s)} ${nombreUnidad(p?.unidad_medida, s)}`;
  const c = contenidoPorPresentacion(p);
  if (c <= 1 || !p?.unidad_compra) return base;
  const pres = s / c;
  return `${base} · ${formatoNumero(Math.floor(pres * 10) / 10)} ${nombreUnidad(p.unidad_compra, pres)}`;
}
