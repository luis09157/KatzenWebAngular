/** Ticket unificado por visita + CxC. Spec 032. */
import { CajaCategoria } from '../finanzas/caja.models';
import { DomicilioDatos } from '../domicilios/domicilio.models';
import type { PendientesTicket } from './ticket-atomico.util';

export type VisitaEstado = 'abierta' | 'parcial' | 'cerrada' | 'cancelada';

export type VisitaLineaCategoria =
  | 'consulta'
  | 'vacuna'
  | 'banio'
  | 'corte'
  | 'venta_producto'
  | 'pension'
  | 'cirugia'
  /** Spec 107 — traslado a domicilio (línea propia). */
  | 'domicilio'
  | 'otro';

export const VISITA_ESTADO_LABELS: Record<VisitaEstado, string> = {
  abierta: 'Abierta',
  parcial: 'Pago parcial',
  cerrada: 'Cerrada',
  cancelada: 'Cancelada',
};

export const VISITA_LINEA_CATEGORIA_LABELS: Record<VisitaLineaCategoria, string> = {
  consulta: 'Consulta',
  vacuna: 'Vacuna',
  banio: 'Baño / peluquería',
  corte: 'Corte',
  venta_producto: 'Producto',
  pension: 'Pensión',
  cirugia: 'Cirugía',
  domicilio: 'Domicilio',
  otro: 'Otro',
};

/** Mapeo categoría de línea → categoría de caja al cobrar. */
export const VISITA_LINEA_A_CAJA: Record<VisitaLineaCategoria, CajaCategoria> = {
  consulta: 'consulta',
  vacuna: 'vacuna',
  banio: 'banio',
  corte: 'corte',
  venta_producto: 'venta_producto',
  pension: 'pension',
  cirugia: 'cirugia',
  domicilio: 'domicilio',
  otro: 'otro',
};

export interface VisitaLinea {
  id: string;
  descripcion: string;
  monto: number;
  categoria: VisitaLineaCategoria;
  citaId?: string;
  banioId?: string;
  vacunaId?: string;
  productoId?: string;
  /** Spec 045 — unidades vendidas (aditivo; UI ticket). */
  cantidad?: number;
  pensionId?: string;
  historialId?: string;
  movimientoInventarioId?: string;
  /** Spec 127 — kits: componentes que salieron del inventario, para regresarlos exactos (aditivo). */
  salidasInventario?: { productoId: string; cantidad: number; movimientoId?: string }[];
  /** Spec 056 — catálogo ServiciosClinica (aditivo). */
  servicioClinicaId?: string;
  /** Snapshot económico (aditivo; no rompe cobro). Totales de línea salvo precio_venta (unitario). */
  costo?: number;
  precio_venta?: number;
  iva?: number;
  ganancia?: number;
  aplicaIva?: boolean;
  tasaIva?: number;
  /** Spec 107 — datos del domicilio (km, tipo, gasolina, sugerido, precio). */
  domicilio?: DomicilioDatos;
  /** Spec 107 — de qué baño/cita viene el domicilio (no usa banioId para no confundir el cobro del baño). */
  domicilioDe?: { tipo: 'banio' | 'cita'; id: string };
  /** Spec 147 — pesos descontados; `monto` ya viene rebajado (aditivo). */
  descuento?: number;
  /** Si el descuento fue en porcentaje: cuál. */
  descuentoPct?: number;
  descuentoMotivo?: string;
  descuentoPorUid?: string;
  descuentoPorNombre?: string;
  /** Spec 064 — línea devuelta (aditivo). */
  fueDevuelto?: boolean;
  devueltaEn?: string;
}

export interface Visita {
  id?: string;
  cliente_id: string;
  cliente?: string;
  paciente_id?: string;
  paciente?: string;
  fecha: string;
  estado: VisitaEstado;
  lineas: VisitaLinea[];
  total: number;
  pagado: number;
  saldo: number;
  cajaMovimientoIds?: string[];
  notas?: string;
  /** Spec 035 — staff que atendió (opcional). */
  atendidoPorUid?: string;
  atendidoPorNombre?: string;
  /** Spec 071 — folio de ticket (KV-YYYYMMDD-NNN). Aditivo. */
  folio?: string;
  /** Spec 046 — venta de mostrador sin cliente real. */
  esMostrador?: boolean;
  activo: boolean;
  /** Spec 127 — al borrar el ticket: cuándo se regresaron sus productos al inventario (aditivo). */
  inventarioRegresadoEn?: string;
  /** Spec 132 — cobro o devolución ya decididos; falta escribirlos en caja o inventario (aditivo, se vacía solo). */
  pendientesDeGuardar?: PendientesTicket;
  created_at: string;
  updated_at?: string;
  created_by?: string;
  sucursalId?: string;
}

export interface VisitaFormData {
  cliente_id: string;
  cliente?: string;
  paciente_id?: string;
  paciente?: string;
  fecha: string;
  notas?: string;
  atendidoPorUid?: string;
  atendidoPorNombre?: string;
  lineas?: VisitaLinea[];
  /** Spec 046 */
  esMostrador?: boolean;
}

export interface VisitaKpis {
  visitasHoy: number;
  abiertas: number;
  parciales: number;
  saldoPorCobrar: number;
  cerradasHoy: number;
}
