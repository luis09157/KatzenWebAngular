/**
 * Spec 123 — cobro, devolución y alta de líneas del ticket «todo o nada».
 *
 * Antes cada operación eran varios pasos sueltos (caja → ticket, o inventario → caja → ticket).
 * Si fallaba uno a la mitad quedaba dinero en caja con el ticket «por cobrar» (se podía cobrar
 * dos veces) o un servicio agregado se perdía porque otra persona guardó el ticket al mismo tiempo.
 * Aquí se arman las escrituras para que vayan juntas en una sola actualización de RTDB.
 * Funciones puras: no tocan Firebase.
 */
import { CajaMovimiento } from '../finanzas/caja.models';
import { marcarLineasDevueltas } from './pos-devolucion.util';
import { sanitizeVisitaLineasForRtdb } from './visita-linea-rtdb.util';
import { Visita, VisitaEstado, VisitaLinea } from './visitas.models';
import { recalcularVisita, roundMoney } from './visitas.util';

export const RUTA_VISITAS = 'Katzen/Visitas';
export const RUTA_MOVIMIENTOS_CAJA = 'Katzen/Caja/Movimientos';

/** Movimiento de caja ya armado, con su clave reservada (aún sin guardar). */
export interface MovimientoArmado {
  id: string;
  row: CajaMovimiento;
}

type VisitaParaCobro = Pick<Visita, 'lineas' | 'pagado' | 'saldo' | 'estado' | 'cajaMovimientoIds'>;

export interface EscrituraTicket {
  /** Rutas completas → valor, para `ref().update(updates)` en la raíz. */
  updates: Record<string, unknown>;
  pagado: number;
  saldo: number;
  estado: VisitaEstado;
  movIds: string[];
}

function camposVisita(visitaId: string, valores: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valores)) out[`${RUTA_VISITAS}/${visitaId}/${k}`] = v;
  return out;
}

function idsConNuevos(previos: string[] | null | undefined, nuevos: string[]): string[] {
  const ids = [...(previos || [])];
  for (const id of nuevos) if (!ids.includes(id)) ids.push(id);
  return ids;
}

/** Cobro: los ingresos de caja y el ticket (pagado, saldo, estado) en una sola escritura. */
export function armarCobroAtomico(
  visitaId: string,
  visita: VisitaParaCobro,
  movimientos: MovimientoArmado[],
  ahoraIso: string
): EscrituraTicket {
  if (visita.estado === 'cancelada' || visita.estado === 'cerrada') {
    throw new Error('La visita no admite más cobros');
  }
  const monto = roundMoney(movimientos.reduce((s, m) => s + (Number(m.row.monto) || 0), 0));
  if (!movimientos.length || monto <= 0) throw new Error('El monto debe ser mayor a 0');
  if (monto > roundMoney(Number(visita.saldo) || 0) + 0.01) {
    throw new Error('El monto no puede superar el saldo pendiente');
  }
  const lineas = sanitizeVisitaLineasForRtdb(visita.lineas || []);
  const calc = recalcularVisita({
    lineas,
    pagado: roundMoney((Number(visita.pagado) || 0) + monto),
    estado: visita.estado,
  });
  const movIds = idsConNuevos(
    visita.cajaMovimientoIds,
    movimientos.map((m) => m.id)
  );
  const updates: Record<string, unknown> = {};
  for (const m of movimientos) updates[`${RUTA_MOVIMIENTOS_CAJA}/${m.id}`] = m.row;
  Object.assign(
    updates,
    camposVisita(visitaId, {
      pagado: calc.pagado,
      saldo: calc.saldo,
      total: calc.total,
      estado: calc.estado,
      cajaMovimientoIds: movIds,
      updated_at: ahoraIso,
    })
  );
  return { updates, pagado: calc.pagado, saldo: calc.saldo, estado: calc.estado, movIds };
}

/** Devolución: el egreso de caja y las líneas marcadas como devueltas en una sola escritura. */
export function armarDevolucionAtomica(
  visitaId: string,
  visita: VisitaParaCobro,
  lineaIds: string[],
  egreso: MovimientoArmado,
  ahoraIso: string
): EscrituraTicket {
  if (visita.estado === 'cancelada') throw new Error('La visita cancelada no admite devoluciones');
  const monto = roundMoney(Number(egreso.row.monto) || 0);
  const lineas = sanitizeVisitaLineasForRtdb(marcarLineasDevueltas(visita.lineas || [], lineaIds, ahoraIso));
  const pagado = roundMoney(Math.max(0, (Number(visita.pagado) || 0) - monto));
  const calc = recalcularVisita({ lineas, pagado, estado: visita.estado });
  const movIds = idsConNuevos(visita.cajaMovimientoIds, [egreso.id]);
  const updates: Record<string, unknown> = { [`${RUTA_MOVIMIENTOS_CAJA}/${egreso.id}`]: egreso.row };
  Object.assign(
    updates,
    camposVisita(visitaId, {
      lineas,
      pagado: calc.pagado,
      saldo: calc.saldo,
      total: calc.total,
      estado: calc.estado,
      cajaMovimientoIds: movIds,
      updated_at: ahoraIso,
    })
  );
  return { updates, pagado: calc.pagado, saldo: calc.saldo, estado: calc.estado, movIds };
}

/**
 * Para una transacción RTDB sobre `Katzen/Visitas/{id}`: agrega la línea al ticket TAL COMO ESTÁ
 * en el servidor y recalcula totales. `null` (sin dato local aún) se devuelve igual para que
 * Firebase reintente con el valor real.
 */
export function agregarLineaAlTicket(
  raw: Record<string, unknown> | null,
  linea: VisitaLinea,
  ahoraIso: string
): Record<string, unknown> | null {
  if (!raw) return raw;
  const previas = Array.isArray(raw['lineas'])
    ? (raw['lineas'] as VisitaLinea[])
    : raw['lineas'] && typeof raw['lineas'] === 'object'
      ? (Object.values(raw['lineas'] as Record<string, VisitaLinea>) as VisitaLinea[])
      : [];
  const lineas = sanitizeVisitaLineasForRtdb([...previas.filter(Boolean), linea]);
  const estadoPrevio = raw['estado'] as VisitaEstado | undefined;
  const calc = recalcularVisita({ lineas, pagado: Number(raw['pagado']) || 0, estado: estadoPrevio });
  return {
    ...raw,
    lineas,
    total: calc.total,
    pagado: calc.pagado,
    saldo: calc.saldo,
    estado: estadoPrevio === 'cancelada' ? 'cancelada' : calc.estado,
    updated_at: ahoraIso,
  };
}

/**
 * Error en un paso POSTERIOR a guardar el ticket (vincular orígenes, saldo del cliente…).
 * El ticket sí quedó guardado: quien llama NO debe deshacer lo que ya hizo (p. ej. regresar
 * producto al inventario), porque el ticket ya lo tiene registrado.
 */
export function errorTicketGuardado(error: unknown): Error {
  const e = error instanceof Error ? error : new Error(String(error ?? 'Error'));
  (e as Error & { ticketGuardado?: boolean }).ticketGuardado = true;
  return e;
}

export function fueTicketGuardado(error: unknown): boolean {
  return !!(error && typeof error === 'object' && (error as { ticketGuardado?: boolean }).ticketGuardado);
}

/** Spec 124 — `Katzen/Caja/TicketDelDia/{fecha}/{clienteId}` = id del ticket abierto de ese día. */
export const RUTA_TICKET_DEL_DIA = 'Katzen/Caja/TicketDelDia';
export const RUTA_FOLIOS_TICKET = 'Katzen/Caja/FoliosTicket';

/**
 * Para la transacción que aparta el ticket del día de un cliente. Dos «mandar a cobrar» al mismo
 * tiempo creaban dos tickets abiertos. Solo se aparta si está libre o si sigue apuntando al ticket
 * viejo (`previo`, ya cerrado o cancelado); si otro lo apartó primero, se aborta (undefined).
 */
export function apartarTicketDelDia(actual: unknown, previo: string | null, nuevoId: string): string | undefined {
  const a = typeof actual === 'string' ? actual : '';
  if (!a || (previo && a === previo)) return nuevoId;
  return undefined;
}
