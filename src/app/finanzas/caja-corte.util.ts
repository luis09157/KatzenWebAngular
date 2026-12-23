import { CajaCorte, CajaEfectivo, CajaMetodoPago, CajaMovimiento } from './caja.models';
import { Visita } from '../visitas/visitas.models';
import { totalDescuento } from '../visitas/descuento.util';
import { fondoInicialDesdeUltimoCorte } from './caja-turno.util';
import { roundMoney } from '../visitas/visitas.util';

export interface CorteCajaCalculo {
  ingresosEfectivo: number;
  egresosEfectivo: number;
  esperado: number;
  diferencia: number;
  cuadrado: boolean;
}

export function efectivoNetoDelDia(
  movimientos: CajaMovimiento[],
  fecha: string
): { ingresos: number; egresos: number } {
  const delDia = (movimientos || []).filter(
    (m) => m.activo !== false && m.fecha === fecha && m.metodoPago === 'efectivo'
  );
  const ingresos = roundMoney(
    delDia.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + (Number(m.monto) || 0), 0)
  );
  const egresos = roundMoney(delDia.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + (Number(m.monto) || 0), 0));
  return { ingresos, egresos };
}

/** esperado = fondo inicial + ingresos efectivo − egresos efectivo + entradas − salidas (spec 147). */
export function calcularCorteCaja(input: {
  fondoInicial: number;
  ingresosEfectivo: number;
  egresosEfectivo: number;
  efectivoContado: number;
  entradasEfectivo?: number;
  salidasEfectivo?: number;
}): CorteCajaCalculo {
  const fondoInicial = roundMoney(Number(input.fondoInicial) || 0);
  const ingresosEfectivo = roundMoney(Number(input.ingresosEfectivo) || 0);
  const egresosEfectivo = roundMoney(Number(input.egresosEfectivo) || 0);
  const efectivoContado = roundMoney(Number(input.efectivoContado) || 0);
  const entradas = roundMoney(Number(input.entradasEfectivo) || 0);
  const salidas = roundMoney(Number(input.salidasEfectivo) || 0);
  const esperado = roundMoney(fondoInicial + ingresosEfectivo - egresosEfectivo + entradas - salidas);
  const diferencia = roundMoney(efectivoContado - esperado);
  return {
    ingresosEfectivo,
    egresosEfectivo,
    esperado,
    diferencia,
    cuadrado: Math.abs(diferencia) < 0.01,
  };
}

/** Cortes activos de un día, del más viejo al más nuevo. */
export function cortesDelDia(cortes: CajaCorte[] | null | undefined, fecha: string): CajaCorte[] {
  const f = String(fecha || '').slice(0, 10);
  return (cortes || [])
    .filter((c) => !!c && c.activo !== false && String(c.fecha || '').slice(0, 10) === f)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

/**
 * Movimientos del día que todavía no entran en ningún corte:
 * todos si no hay corte; si hay, los creados después del último corte (2026-10-26).
 */
export function movimientosPendientesDeCorte<T extends Pick<CajaMovimiento, 'activo' | 'fecha' | 'createdAt'>>(
  movimientos: T[] | null | undefined,
  cortes: CajaCorte[] | null | undefined,
  fecha: string
): T[] {
  const f = String(fecha || '').slice(0, 10);
  const delDia = (movimientos || []).filter((m) => m && m.activo !== false && m.fecha === f);
  const previos = cortesDelDia(cortes, f);
  if (!previos.length) return delDia;
  const desde = String(previos[previos.length - 1].createdAt || '');
  return delDia.filter((m) => !!m.createdAt && String(m.createdAt) > desde);
}

/** Ingresos y egresos en efectivo de una lista ya filtrada. */
export function efectivoNeto(movimientos: CajaMovimiento[]): { ingresos: number; egresos: number } {
  const ef = (movimientos || []).filter((m) => m.activo !== false && m.metodoPago === 'efectivo');
  return {
    ingresos: roundMoney(ef.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + (Number(m.monto) || 0), 0)),
    egresos: roundMoney(ef.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + (Number(m.monto) || 0), 0)),
  };
}

/**
 * Fondo con el que arranca el corte:
 * - Corte complementario: lo que quedó en caja en el corte anterior del mismo día.
 * - Primer corte del día: el fondo del turno; si no hubo turno (día sin cobros), lo que quedó en el último corte anterior.
 */
export function fondoParaCorte(
  cortes: CajaCorte[] | null | undefined,
  fecha: string,
  fondoTurno?: number | null
): number {
  const f = String(fecha || '').slice(0, 10);
  const previosDia = cortesDelDia(cortes, f);
  if (previosDia.length) {
    return fondoInicialDesdeUltimoCorte([previosDia[previosDia.length - 1]]);
  }
  if (fondoTurno != null && Number.isFinite(Number(fondoTurno))) {
    return roundMoney(Number(fondoTurno));
  }
  const anteriores = (cortes || []).filter((c) => !!c && String(c.fecha || '').slice(0, 10) < f);
  return fondoInicialDesdeUltimoCorte(anteriores);
}

/** Lo que queda en caja tras el retiro (nunca negativo). */
export function fondoSiguienteTrasRetiro(efectivoContado: number, retiro: number): number {
  return roundMoney(Math.max(0, (Number(efectivoContado) || 0) - (Number(retiro) || 0)));
}

/** Spec 147 — entradas y retiros de una lista ya filtrada. */
export function sumarEfectivo(lista: CajaEfectivo[] | null | undefined): { entradas: number; salidas: number } {
  const suma = (tipo: CajaEfectivo['tipo']) =>
    roundMoney(
      (lista || [])
        .filter((e) => e && e.activo !== false && e.tipo === tipo)
        .reduce((s, e) => s + (Number(e.monto) || 0), 0)
    );
  return { entradas: suma('entrada'), salidas: suma('retiro') };
}

/** Lo que debe haber en la caja en este momento, según lo registrado. */
export function efectivoEnCaja(input: {
  movimientos: CajaMovimiento[] | null | undefined;
  efectivo: CajaEfectivo[] | null | undefined;
  cortes: CajaCorte[] | null | undefined;
  fecha: string;
  fondoTurno?: number | null;
}): number {
  const neto = efectivoNeto(movimientosPendientesDeCorte(input.movimientos, input.cortes, input.fecha));
  const ef = sumarEfectivo(movimientosPendientesDeCorte(input.efectivo, input.cortes, input.fecha));
  return roundMoney(
    fondoParaCorte(input.cortes, input.fecha, input.fondoTurno) +
      neto.ingresos -
      neto.egresos +
      ef.entradas -
      ef.salidas
  );
}

export interface ResumenMetodo {
  cobrado: number;
  /** Cobrado menos devoluciones y gastos pagados con ese método. */
  esperado: number;
}

export interface ResumenCorte {
  efectivo: ResumenMetodo;
  tarjeta: ResumenMetodo;
  transferencia: ResumenMetodo;
  totalCobrado: number;
  /** Egresos ligados a un ticket. */
  devoluciones: number;
  /** Los demás egresos. */
  gastos: number;
  tickets: number;
}

/** Spec 147 — todo lo que entra en el corte, por método de pago. Recibe la lista ya filtrada. */
export function resumenDelCorte(movimientos: CajaMovimiento[] | null | undefined): ResumenCorte {
  const activos = (movimientos || []).filter((m) => m && m.activo !== false);
  const suma = (lista: CajaMovimiento[]) => roundMoney(lista.reduce((s, m) => s + (Number(m.monto) || 0), 0));
  const ingresos = activos.filter((m) => m.tipo === 'ingreso');
  const egresos = activos.filter((m) => m.tipo === 'egreso');
  const metodo = (k: CajaMetodoPago): ResumenMetodo => {
    const cobrado = suma(ingresos.filter((m) => m.metodoPago === k));
    return { cobrado, esperado: roundMoney(cobrado - suma(egresos.filter((m) => m.metodoPago === k))) };
  };
  return {
    efectivo: metodo('efectivo'),
    tarjeta: metodo('tarjeta'),
    transferencia: metodo('transferencia'),
    totalCobrado: suma(ingresos),
    devoluciones: suma(egresos.filter((m) => !!m.visitaId)),
    gastos: suma(egresos.filter((m) => !m.visitaId)),
    tickets: new Set(ingresos.map((m) => m.visitaId).filter(Boolean)).size,
  };
}

/** Tickets que se cobraron en estos movimientos. */
export function ticketsDelCorte(movimientos: CajaMovimiento[] | null | undefined): string[] {
  const ids = (movimientos || []).filter((m) => m.tipo === 'ingreso' && !!m.visitaId).map((m) => m.visitaId!);
  return [...new Set(ids)];
}

/**
 * Descuentos dados en los tickets del corte. Un ticket pagado en partes se cuenta una sola vez:
 * en el corte donde entró su primer pago.
 */
export function descuentosDelCorte(
  visitas: Array<Pick<Visita, 'lineas' | 'cajaMovimientoIds'> | null | undefined>,
  movimientos: CajaMovimiento[] | null | undefined
): number {
  const ids = new Set((movimientos || []).map((m) => m.id));
  return roundMoney(
    visitas
      .filter((v) => !!v && ids.has((v.cajaMovimientoIds || [])[0]))
      .reduce((s, v) => s + totalDescuento(v!.lineas), 0)
  );
}

/** Solo se anula el último corte y solo el mismo día: los siguientes parten de lo que dejó. */
export function puedeAnularCorte(
  corte: CajaCorte | null | undefined,
  cortes: CajaCorte[] | null | undefined,
  hoy: string
): boolean {
  if (!corte?.id || corte.activo === false || String(corte.fecha || '').slice(0, 10) !== hoy) return false;
  return !(cortes || []).some(
    (c) => c && c.id !== corte.id && c.activo !== false && String(c.createdAt || '') > String(corte.createdAt || '')
  );
}
