/**
 * Spec 147 — descuentos en el ticket.
 *
 * El descuento vive en cada línea: `monto` queda YA rebajado (lo que se cobra) y `descuento` guarda los
 * pesos que se quitaron. Así el total, el saldo, la caja, las devoluciones y los reportes siguen sumando
 * `monto` como siempre, y la app móvil no necesita cambios.
 */
import { desglosarPrecioIvaIncluido } from '../core/utils/precio-margen.util';
import { VisitaLinea } from './visitas.models';

export type DescuentoTipo = 'porcentaje' | 'monto';

export interface DescuentoSolicitud {
  tipo: DescuentoTipo;
  valor: number;
  motivo: string;
  /** Vacío = todo el ticket. */
  lineaId?: string;
}

export interface DescuentoAutor {
  uid?: string;
  nombre?: string;
}

const centavos = (n: unknown): number => Math.round((Number(n) || 0) * 100);
const pesos = (c: number): number => c / 100;

/** Lo que costaba la línea antes del descuento. */
export function montoSinDescuento(l: Pick<VisitaLinea, 'monto' | 'descuento'>): number {
  return pesos(centavos(l.monto) + centavos(l.descuento));
}

/** Pesos descontados en el ticket (sin contar lo devuelto). */
export function totalDescuento(lineas: VisitaLinea[] | null | undefined): number {
  return pesos((lineas || []).reduce((s, l) => (!l || l.fueDevuelto ? s : s + centavos(l.descuento)), 0));
}

/** IVA y ganancia de la línea según lo que de verdad se cobra. */
function economiaTrasDescuento(l: VisitaLinea, monto: number): Partial<VisitaLinea> {
  const tieneEconomia = l.costo != null || l.iva != null || l.ganancia != null || l.aplicaIva != null;
  if (!tieneEconomia) return {};
  const d = desglosarPrecioIvaIncluido({
    precioVenta: monto,
    costo: l.costo,
    aplicaIva: l.aplicaIva === true,
    tasaIva: l.tasaIva,
  });
  return { iva: d.ivaTrasladado, ganancia: d.ganancia };
}

/** Quita el descuento de una línea (no deja campos vacíos: Firebase rechaza `undefined`). */
export function quitarDescuentoLinea(l: VisitaLinea): VisitaLinea {
  if (!centavos(l.descuento)) return l;
  const monto = montoSinDescuento(l);
  const limpia: VisitaLinea = { ...l, monto, ...economiaTrasDescuento(l, monto) };
  delete limpia.descuento;
  delete limpia.descuentoPct;
  delete limpia.descuentoMotivo;
  delete limpia.descuentoPorUid;
  delete limpia.descuentoPorNombre;
  return limpia;
}

export function quitarDescuentos(lineas: VisitaLinea[], lineaId?: string): VisitaLinea[] {
  return lineas.map((l) => (lineaId && l.id !== lineaId ? l : quitarDescuentoLinea(l)));
}

function ponerDescuento(
  base: VisitaLinea,
  descCentavos: number,
  sol: DescuentoSolicitud,
  autor: DescuentoAutor
): VisitaLinea {
  if (descCentavos <= 0) return base;
  const monto = pesos(centavos(base.monto) - descCentavos);
  const out: VisitaLinea = {
    ...base,
    monto,
    ...economiaTrasDescuento(base, monto),
    descuento: pesos(descCentavos),
    descuentoMotivo: sol.motivo.trim(),
  };
  if (sol.tipo === 'porcentaje') out.descuentoPct = sol.valor;
  if (autor.uid) out.descuentoPorUid = autor.uid;
  if (autor.nombre) out.descuentoPorNombre = autor.nombre;
  return out;
}

/** Líneas a las que se les puede rebajar algo con esta solicitud. */
function lineasElegibles(lineas: VisitaLinea[], lineaId?: string): VisitaLinea[] {
  return lineas.filter((l) => !l.fueDevuelto && montoSinDescuento(l) > 0 && (!lineaId || l.id === lineaId));
}

/** Total del ticket si se aplica la solicitud (el descuento nuevo reemplaza al que tuviera la línea). */
export function validarDescuento(lineas: VisitaLinea[], sol: DescuentoSolicitud): string | null {
  const elegibles = lineasElegibles(lineas, sol.lineaId);
  if (!elegibles.length) return 'No hay nada a qué aplicarle el descuento.';
  const valor = Number(sol.valor);
  if (!Number.isFinite(valor) || valor <= 0) return 'Escribe de cuánto es el descuento.';
  if (sol.tipo === 'porcentaje' && valor > 100) return 'El porcentaje no puede pasar de 100.';
  const base = elegibles.reduce((s, l) => s + centavos(montoSinDescuento(l)), 0);
  if (sol.tipo === 'monto' && centavos(valor) > base) {
    return 'El descuento no puede ser mayor que el precio.';
  }
  const queda = aplicarDescuento(lineas, sol).reduce((s, l) => (l.fueDevuelto ? s : s + centavos(l.monto)), 0);
  if (queda <= 0) return 'El ticket no puede quedar en $0.';
  if (String(sol.motivo || '').trim().length < 3) return 'Escribe el motivo.';
  return null;
}

/**
 * Aplica el descuento a una línea o reparte el del ticket entre todas, en proporción a su precio.
 * Los centavos que sobran del reparto se acomodan para que la suma sea exacta.
 */
export function aplicarDescuento(
  lineas: VisitaLinea[],
  sol: DescuentoSolicitud,
  autor: DescuentoAutor = {}
): VisitaLinea[] {
  const elegibles = new Set(lineasElegibles(lineas, sol.lineaId).map((l) => l.id));
  const limpias = lineas.map((l) => (elegibles.has(l.id) ? quitarDescuentoLinea(l) : l));
  const base = limpias.filter((l) => elegibles.has(l.id)).map((l) => ({ id: l.id, c: centavos(l.monto) }));
  const total = base.reduce((s, b) => s + b.c, 0);
  if (!total) return lineas;
  const pedido = sol.tipo === 'porcentaje' ? Math.round((total * Number(sol.valor)) / 100) : centavos(sol.valor);
  const objetivo = Math.min(total, Math.max(0, pedido));
  const partes = base.map((b) => {
    const exacto = (objetivo * b.c) / total;
    return { ...b, d: Math.floor(exacto), resto: exacto - Math.floor(exacto) };
  });
  let faltan = objetivo - partes.reduce((s, p) => s + p.d, 0);
  for (const p of [...partes].sort((a, b) => b.resto - a.resto)) {
    if (faltan <= 0) break;
    if (p.d < p.c) {
      p.d += 1;
      faltan -= 1;
    }
  }
  const porId = new Map(partes.map((p) => [p.id, p.d]));
  return limpias.map((l) => (porId.has(l.id) ? ponerDescuento(l, porId.get(l.id)!, sol, autor) : l));
}

/**
 * Al cambiar la cantidad: un porcentaje sigue siendo el mismo porcentaje; un descuento en pesos se
 * queda en los mismos pesos (no se multiplica por pieza) y nunca pasa del precio.
 */
export function conservarDescuento(anterior: VisitaLinea, nuevaSinDescuento: VisitaLinea): VisitaLinea {
  const previo = centavos(anterior.descuento);
  if (!previo) return nuevaSinDescuento;
  const c = centavos(nuevaSinDescuento.monto);
  const pct = Number(anterior.descuentoPct) || 0;
  const d = Math.min(c, pct > 0 ? Math.round((c * pct) / 100) : previo);
  return ponerDescuento(
    nuevaSinDescuento,
    d,
    { tipo: pct > 0 ? 'porcentaje' : 'monto', valor: pct || pesos(previo), motivo: anterior.descuentoMotivo || '' },
    { uid: anterior.descuentoPorUid, nombre: anterior.descuentoPorNombre }
  );
}
