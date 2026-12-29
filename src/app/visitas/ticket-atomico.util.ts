/**
 * Spec 123 — cobro, devolución y alta de líneas del ticket «todo o nada».
 *
 * Antes cada operación eran varios pasos sueltos (caja → ticket, o inventario → caja → ticket).
 * Si fallaba uno a la mitad quedaba dinero en caja con el ticket «por cobrar» (se podía cobrar
 * dos veces) o un servicio agregado se perdía porque otra persona guardó el ticket al mismo tiempo.
 * Spec 132: además, con dos equipos a la vez solo uno gana. El cambio se hace con una transacción sobre
 * el ticket, que deja apuntado lo que falta en caja e inventario; quien siga lo termina una sola vez.
 * Funciones puras: no tocan Firebase.
 */
import { omitUndefinedRtdb } from '../core/utils/omit-undefined-rtdb.util';
import { normalizeFechaIso } from '../core/utils/periodo-filtro.util';
import { CajaMovimiento } from '../finanzas/caja.models';
import { lineasADevolver, marcarLineasDevueltas, montoDevolucion } from './pos-devolucion.util';
import type { LoteTomado } from '../inventario/lotes.util';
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

/** Regreso de producto apuntado en el ticket, aún sin aplicar al inventario (spec 132). */
export interface EntradaPendiente {
  productoId: string;
  cantidad: number;
  motivo: string;
  observaciones: string;
  visitaId: string;
  /** Spec 156 — lotes de donde salió, para regresarlo ahí. */
  lotes?: LoteTomado[];
  usuario_responsable_id: string;
  created_at: string;
}

/**
 * Spec 132 — lo que el ticket ya decidió y falta escribir en caja e inventario. Se guarda en la misma
 * transacción del ticket, con ids reservados; terminarlo dos veces no duplica nada.
 */
export interface PendientesTicket {
  caja?: Record<string, CajaMovimiento>;
  entradas?: Record<string, EntradaPendiente>;
}

type TicketRaw = Record<string, unknown>;

/** Resultado de aplicar un cambio al ticket tal como está en el servidor. */
export type CambioTicket = { ticket: TicketRaw; error?: undefined } | { ticket?: undefined; error: string };

/** Lo que este equipo vio al empezar a cobrar; si el servidor ya no coincide, otro equipo cobró. */
export interface TicketVisto {
  pagado: number;
  movimientos: number;
}

export const MENSAJE_COBRO_DE_OTRO =
  'Otro equipo acaba de mover el dinero de este ticket. Este cobro no se guardó: ciérralo y vuelve a abrirlo para ver cuánto falta.';
export const MENSAJE_YA_DEVUELTO =
  'Esta devolución ya se hizo en otro equipo. No se devolvió otra vez: cierra el ticket y vuelve a abrirlo.';
export const MENSAJE_TICKET_BORRADO = 'Este ticket se borró en otro equipo. No se guardaron los cambios.';

export function lineasDeTicket(raw: TicketRaw): VisitaLinea[] {
  const l = raw['lineas'];
  if (Array.isArray(l)) return (l as VisitaLinea[]).filter(Boolean);
  return l && typeof l === 'object' ? Object.values(l as Record<string, VisitaLinea>).filter(Boolean) : [];
}

function idsCaja(raw: TicketRaw): string[] {
  const ids = raw['cajaMovimientoIds'];
  return Array.isArray(ids) ? (ids as string[]).filter(Boolean) : [];
}

function apuntar(raw: TicketRaw, caja: MovimientoArmado[], entradas: Record<string, EntradaPendiente> = {}) {
  const previos = (raw['pendientesDeGuardar'] || {}) as PendientesTicket;
  return {
    caja: { ...(previos.caja || {}), ...Object.fromEntries(caja.map((m) => [m.id, m.row])) },
    entradas: { ...(previos.entradas || {}), ...entradas },
  };
}

/** Cobro sobre el ticket del servidor. Los movimientos nuevos van al final: el primer pago sigue primero. */
export function cobrarEnTicket(
  raw: TicketRaw,
  visto: TicketVisto,
  movimientos: MovimientoArmado[],
  ahoraIso: string
): CambioTicket {
  const lineas = lineasDeTicket(raw);
  const actual = recalcularVisita({
    lineas,
    pagado: Number(raw['pagado']) || 0,
    estado: raw['estado'] as VisitaEstado | undefined,
  });
  const ids = idsCaja(raw);
  if (raw['activo'] === false || actual.estado === 'cancelada') return { error: MENSAJE_TICKET_BORRADO };
  if (roundMoney(visto.pagado) !== actual.pagado || visto.movimientos !== ids.length) {
    return { error: MENSAJE_COBRO_DE_OTRO };
  }
  if (actual.estado === 'cerrada') return { error: 'La visita no admite más cobros' };
  const monto = roundMoney(movimientos.reduce((s, m) => s + (Number(m.row.monto) || 0), 0));
  if (!movimientos.length || monto <= 0) return { error: 'El monto debe ser mayor a 0' };
  if (monto > actual.saldo + 0.01) return { error: 'El monto no puede superar el saldo pendiente' };
  const calc = recalcularVisita({ lineas, pagado: roundMoney(actual.pagado + monto), estado: actual.estado });
  return {
    ticket: {
      ...raw,
      pagado: calc.pagado,
      saldo: calc.saldo,
      total: calc.total,
      estado: calc.estado,
      cajaMovimientoIds: [...ids, ...movimientos.map((m) => m.id)],
      pendientesDeGuardar: apuntar(raw, movimientos),
      updated_at: ahoraIso,
    },
  };
}

/** Devolución sobre el ticket del servidor: solo si TODAS las líneas siguen sin devolverse. */
export function devolverEnTicket(
  raw: TicketRaw,
  lineaIds: string[],
  egreso: MovimientoArmado,
  entradas: Record<string, EntradaPendiente>,
  ahoraIso: string
): CambioTicket {
  if (raw['activo'] === false || raw['estado'] === 'cancelada') return { error: MENSAJE_TICKET_BORRADO };
  const previas = lineasDeTicket(raw);
  const sel = lineasADevolver(previas, lineaIds);
  const monto = roundMoney(Number(egreso.row.monto) || 0);
  if (!sel.length || sel.length !== new Set(lineaIds).size || montoDevolucion(sel) !== monto) {
    return { error: MENSAJE_YA_DEVUELTO };
  }
  const lineas = sanitizeVisitaLineasForRtdb(marcarLineasDevueltas(previas, lineaIds, ahoraIso));
  const pagado = roundMoney(Math.max(0, (Number(raw['pagado']) || 0) - monto));
  const calc = recalcularVisita({ lineas, pagado, estado: raw['estado'] as VisitaEstado | undefined });
  return {
    ticket: {
      ...raw,
      lineas,
      pagado: calc.pagado,
      saldo: calc.saldo,
      total: calc.total,
      estado: calc.estado,
      cajaMovimientoIds: [...idsCaja(raw), egreso.id],
      pendientesDeGuardar: apuntar(raw, [egreso], entradas),
      updated_at: ahoraIso,
    },
  };
}

/**
 * Guardar el ticket desde una pantalla sin pisar lo que otro equipo cobró o devolvió mientras tanto
 * (antes se leía `pagado`, y se reescribía: un cobro hecho en medio se borraba y se podía repetir).
 */
export function guardarEnTicket(raw: TicketRaw, patch: Partial<Visita>, ahoraIso: string): CambioTicket {
  const previas = lineasDeTicket(raw);
  const pagadoActual = roundMoney(Number(raw['pagado']) || 0);
  if (patch.lineas != null && patch.estado == null && raw['estado'] === 'cancelada') {
    return { error: MENSAJE_TICKET_BORRADO };
  }
  const devueltas = new Map(previas.filter((l) => l.fueDevuelto).map((l) => [l.id, l]));
  const lineas = sanitizeVisitaLineasForRtdb(
    (patch.lineas ?? previas).map((l) => {
      const d = devueltas.get(l.id);
      return d && !l.fueDevuelto ? { ...l, fueDevuelto: true, devueltaEn: d.devueltaEn } : l;
    })
  );
  const pagado = patch.pagado != null ? patch.pagado : pagadoActual;
  const calc = recalcularVisita({ lineas, pagado, estado: patch.estado ?? (raw['estado'] as VisitaEstado) });
  if (patch.lineas != null && patch.pagado == null && calc.total + 0.01 < pagadoActual) {
    return { error: MENSAJE_COBRO_DE_OTRO };
  }
  return {
    ticket: {
      ...raw,
      ...omitUndefinedRtdb({
        ...patch,
        ...(patch.fecha != null ? { fecha: normalizeFechaIso(patch.fecha) || patch.fecha } : {}),
      } as Record<string, unknown>),
      lineas,
      total: calc.total,
      pagado: calc.pagado,
      saldo: calc.saldo,
      estado: patch.estado === 'cancelada' ? 'cancelada' : calc.estado,
      updated_at: ahoraIso,
    },
  };
}

/** Nodos de origen (baño, cita, pensión, vacuna, consulta) que una línea manda a cobrar. */
export function rutasDeOrigen(linea: VisitaLinea): string[] {
  const r: string[] = [];
  if (linea.banioId) r.push(`Katzen/Banios/${linea.banioId}`);
  if (linea.citaId) r.push(`Katzen/Citas/${linea.citaId}`);
  if (linea.pensionId) r.push(`Katzen/Pension/Estancias/${linea.pensionId}`);
  if (linea.vacunaId) r.push(`Katzen/Vacunas/${linea.vacunaId}`);
  if (linea.historialId) r.push(`Katzen/Historiales_Clinicos/${linea.historialId}`);
  return r;
}

export const MENSAJE_SERVICIO_COBRADO = 'Ya está cobrado en un ticket. Para borrarlo, primero devuélvelo en Cobrar.';

/** Líneas vivas (sin devolver) de un servicio en el ticket, con su domicilio. */
export function lineasDeServicio(raw: TicketRaw | null, ruta: string): VisitaLinea[] {
  if (!raw || raw['activo'] === false || raw['estado'] === 'cancelada') return [];
  return lineasDeTicket(raw).filter((l) => {
    if (l.fueDevuelto) return false;
    const dom = l.domicilioDe;
    const rutaDom = dom ? `Katzen/${dom.tipo === 'banio' ? 'Banios' : 'Citas'}/${dom.id}` : '';
    return rutasDeOrigen(l).includes(ruta) || rutaDom === ruta;
  });
}

/** Spec 155 — quita del ticket un servicio que se va a borrar. Con cobros no se puede. */
export function quitarServicioEnTicket(raw: TicketRaw, ruta: string, ahoraIso: string): CambioTicket {
  const quitar = new Set(lineasDeServicio(raw, ruta).map((l) => l.id));
  if (!quitar.size) return { ticket: raw };
  if ((Number(raw['pagado']) || 0) > 0.009 || raw['estado'] === 'cerrada') return { error: MENSAJE_SERVICIO_COBRADO };
  const quedan = lineasDeTicket(raw).filter((l) => !quitar.has(l.id));
  const cambio = guardarEnTicket(raw, { lineas: quedan }, ahoraIso);
  // Era lo único del ticket: no se deja un ticket vacío por cobrar.
  if (!quedan.length && cambio.ticket) {
    return { ticket: { ...cambio.ticket, activo: false, estado: 'cancelada', saldo: 0 } };
  }
  return cambio;
}

export function origenTieneCobro(o: Record<string, unknown>): boolean {
  return !!(o['cajaMovimientoId'] || o['cobradaEnVisitaId'] || o['pagado'] === true || o['cobrada'] === true);
}

/** Transacción sobre el origen: lo suelta solo si seguía ligado a ESE ticket y no tiene cobro. */
export function soltarOrigen(raw: TicketRaw | null, visitaId: string, ahoraIso: string): TicketRaw | null | undefined {
  if (!raw) return raw;
  if (raw['visitaId'] !== visitaId || origenTieneCobro(raw)) return undefined;
  return { ...raw, visitaId: null, updated_at: ahoraIso };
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
  const lineas = sanitizeVisitaLineasForRtdb([...lineasDeTicket(raw), linea]);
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
