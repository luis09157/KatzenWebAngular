import { ErrorDeDato } from '../core/avisos/avisos.util';
import { Producto } from '../shared/inventario.models';
import { bomDeProducto, buscarProductoPorCodigoKit } from './pos-kit-bom.util';
import { VisitaLinea } from './visitas.models';
import { roundMoney } from './visitas.util';

export function puedeDevolverLinea(
  linea: (Pick<VisitaLinea, 'monto'> & { fueDevuelto?: boolean }) | null | undefined
): boolean {
  if (!linea || linea.fueDevuelto) {
    return false;
  }
  return roundMoney(Number(linea.monto) || 0) > 0;
}

export function lineasADevolver(lineas: VisitaLinea[], ids: string[]): VisitaLinea[] {
  const set = new Set(ids);
  return (lineas || []).filter((l) => set.has(l.id) && puedeDevolverLinea(l));
}

/** Reintegro de anaquel: solo líneas con producto y cantidad. */
export function reintegrosInventario(
  lineas: Pick<VisitaLinea, 'productoId' | 'cantidad'>[]
): { productoId: string; cantidad: number }[] {
  const map = new Map<string, number>();
  for (const l of lineas) {
    const pid = String(l.productoId || '').trim();
    const qty = Number(l.cantidad) || 0;
    if (!pid || qty <= 0) {
      continue;
    }
    map.set(pid, (map.get(pid) || 0) + qty);
  }
  return [...map.entries()].map(([productoId, cantidad]) => ({ productoId, cantidad }));
}

/** ¿La línea descontó producto del inventario y aún no se ha regresado? */
export function lineaDescontoInventario(l: VisitaLinea): boolean {
  return l.categoria === 'venta_producto' && !!l.movimientoInventarioId && !l.fueDevuelto;
}

/**
 * Spec 127 — qué salió del inventario por esta línea, según su movimiento de salida:
 * producto suelto = lo que dice el movimiento; kit = sus componentes (nunca el SKU del kit).
 * `catalogo` solo hace falta en kits vendidos antes de guardar `salidasInventario`.
 */
export function salidasDeLinea(
  linea: VisitaLinea,
  movimiento: { producto_id?: string; cantidad?: number } | null,
  catalogo: Producto[] = []
): { productoId: string; cantidad: number }[] {
  if (linea.salidasInventario?.length) return linea.salidasInventario;
  const deMovimiento = String(movimiento?.producto_id || '');
  const productoId = String(linea.productoId || deMovimiento);
  const cantidad = Number(linea.cantidad) || Number(movimiento?.cantidad) || 0;
  if (!deMovimiento || deMovimiento === productoId) {
    const qty = Number(movimiento?.cantidad) || cantidad;
    return productoId && qty > 0 ? [{ productoId, cantidad: qty }] : [];
  }
  const kit = catalogo.find((p) => p.id === productoId);
  const salidas = bomDeProducto(kit).map((c) => ({
    productoId: String(buscarProductoPorCodigoKit(catalogo, c.codigo)?.id || ''),
    cantidad: c.cantidad * Math.max(1, cantidad),
  }));
  if (!salidas.length || salidas.some((s) => !s.productoId)) {
    throw new ErrorDeDato(`No se pudo saber qué productos llevaba el paquete «${linea.descripcion}».`);
  }
  return salidas;
}

export function montoDevolucion(lineas: VisitaLinea[]): number {
  return roundMoney(lineas.reduce((s, l) => s + (Number(l.monto) || 0), 0));
}

export function marcarLineasDevueltas(lineas: VisitaLinea[], ids: string[], cuandoIso: string): VisitaLinea[] {
  const set = new Set(ids);
  return (lineas || []).map((l) => (set.has(l.id) ? { ...l, fueDevuelto: true, devueltaEn: cuandoIso } : l));
}
