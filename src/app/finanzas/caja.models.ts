/** Movimiento de caja (ingresos / egresos). Specs 014 + 021 + 022. */
export type CajaTipoMovimiento = 'ingreso' | 'egreso';
export type CajaMetodoPago = 'efectivo' | 'tarjeta' | 'transferencia';

/** Categoría operativa / P&L simple (021/022). Opcional en legacy. */
export type CajaCategoria =
  | 'banio'
  | 'corte'
  | 'cirugia'
  | 'venta_producto'
  | 'consulta'
  | 'vacuna'
  | 'pension'
  /** Spec 107 — domicilios cobrados solos en el ticket. */
  | 'domicilio'
  | 'publicidad'
  | 'proveedores'
  | 'sueldos'
  | 'por_revisar'
  | 'gasolina'
  | 'operativo'
  | 'otro';

export const CAJA_CATEGORIA_LABELS: Record<CajaCategoria, string> = {
  banio: 'Baño / peluquería',
  corte: 'Corte',
  cirugia: 'Cirugía',
  venta_producto: 'Venta producto',
  consulta: 'Consulta',
  vacuna: 'Vacuna',
  pension: 'Pensión / alojamiento',
  domicilio: 'Domicilio',
  publicidad: 'Publicidad',
  proveedores: 'Proveedores',
  sueldos: 'Sueldos',
  por_revisar: '⚠ Por revisar',
  gasolina: 'Gasolina',
  operativo: 'Operativo / generales',
  otro: 'Otro',
};

/** Categorías típicas de ingreso. */
export const CAJA_CATEGORIAS_INGRESO: CajaCategoria[] = [
  'banio',
  'corte',
  'cirugia',
  'venta_producto',
  'consulta',
  'vacuna',
  'pension',
  'domicilio',
  'otro',
];

/** Categorías tipificadas de egreso (022 Fase D — sin módulo Gastos). */
export const CAJA_CATEGORIAS_EGRESO: CajaCategoria[] = [
  'publicidad',
  'proveedores',
  'sueldos',
  'gasolina',
  'operativo',
  'otro',
  'por_revisar',
];

/** Al confirmar un gasto «por revisar» se quita el aviso del concepto; la marca de fecha estimada se queda. */
export function conceptoConfirmado(concepto: string): string {
  const aviso = /^⚠ POR REVISAR \([^)]*\) · /i.exec(concepto || '')?.[0];
  if (!aviso) return concepto;
  const resto = concepto.slice(aviso.length);
  return /fecha estimada/i.test(aviso) ? `${resto} (fecha estimada)` : resto;
}

export interface CajaMovimiento {
  id?: string;
  tipo: CajaTipoMovimiento;
  monto: number;
  metodoPago: CajaMetodoPago;
  /** Control fiscal por cobro (domain-context #20). */
  ivaDeclarado: boolean;
  concepto: string;
  /** Fecha del cobro YYYY-MM-DD (local clínica). */
  fecha: string;
  banioId?: string;
  citaId?: string;
  /** Spec 032 — cobro ligado a ticket de visita. */
  visitaId?: string;
  clienteId?: string;
  sucursalId?: string;
  notas?: string;
  /** Spec 021 — taxonomía P&L. */
  categoria?: CajaCategoria;
  plantillaCostoId?: string;
  /** Costo estimado del servicio / COGS asociado al cobro. */
  costoAsociado?: number;
  /** Solo ingresos con costo: monto − costoAsociado. */
  margenEstimado?: number;
  /** Spec 022 — salidas de inventario ligadas al cobro. */
  movimientoInventarioIds?: string[];
  /** Spec 160 — cobro traído del historial de Eleventa (solo lectura). */
  origenPdv?: 'eleventa';
  activo: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface CajaMovimientoFormData {
  tipo: CajaTipoMovimiento;
  monto: number;
  metodoPago: CajaMetodoPago;
  ivaDeclarado: boolean;
  concepto: string;
  fecha: string;
  banioId?: string;
  citaId?: string;
  /** Spec 032 — cobro ligado a ticket de visita. */
  visitaId?: string;
  clienteId?: string;
  notas?: string;
  categoria?: CajaCategoria;
  plantillaCostoId?: string;
  costoAsociado?: number;
  /** Spec 022 — IDs de movimientos de inventario ligados. */
  movimientoInventarioIds?: string[];
}

/** Spec 071 — turno diario (aditivo). Clave RTDB = fecha YYYY-MM-DD. */
export interface CajaTurno {
  fecha?: string;
  abiertaEn: string;
  fondoInicial: number;
  corteId?: string;
  sucursalId?: string;
  createdBy?: string;
}

/**
 * Spec 147 — efectivo que entra o sale de la caja SIN ser venta ni gasto: retiro para el dueño o el
 * banco, o cambio que se mete. Va en su propio nodo (`Katzen/Caja/Efectivo`) para que no cuente como
 * gasto ni ingreso en Finanzas. Un gasto pagado con la caja sigue siendo un `CajaMovimiento` egreso.
 */
export type CajaEfectivoTipo = 'retiro' | 'entrada';

export interface CajaEfectivo {
  id?: string;
  tipo: CajaEfectivoTipo;
  monto: number;
  motivo: string;
  /** YYYY-MM-DD (local clínica). */
  fecha: string;
  activo: boolean;
  createdAt: string;
  createdBy?: string;
  createdByNombre?: string;
  updatedAt?: string;
}

/** Spec 064 — arqueo de turno (aditivo). */
export interface CajaCorte {
  id?: string;
  fecha: string;
  fondoInicial: number;
  ingresosEfectivo: number;
  egresosEfectivo: number;
  esperado: number;
  efectivoContado: number;
  diferencia: number;
  cuadrado: boolean;
  notas?: string;
  /** 2026-10-26 — efectivo que se saca de la caja al cerrar (depósito / dueño). */
  retiroEfectivo?: number;
  /** 2026-10-26 — lo que queda en caja = contado − retiro; es el fondo del siguiente corte. */
  fondoSiguiente?: number;
  /** 2026-10-26 — corte de lo cobrado después de un corte del mismo día. */
  complementario?: boolean;
  /** `createdAt` del corte anterior del mismo día (solo complementario). */
  desdeCreatedAt?: string;
  /** Spec 147 — corte completo (todo opcional: los cortes viejos no lo traen). */
  entradasEfectivo?: number;
  /** Retiros hechos durante el día (distinto de `retiroEfectivo`, que es el del cierre). */
  salidasEfectivo?: number;
  /** Cobros por método, antes de devoluciones y gastos. */
  cobradoEfectivo?: number;
  cobradoTarjeta?: number;
  cobradoTransferencia?: number;
  totalCobrado?: number;
  tickets?: number;
  descuentos?: number;
  devoluciones?: number;
  gastos?: number;
  /** Lo que debe decir la terminal / el banco (cobros menos devoluciones y gastos de ese método). */
  esperadoTarjeta?: number;
  esperadoTransferencia?: number;
  /** Lo que dijo la terminal / el banco; vacío = no se revisó. */
  contadoTarjeta?: number;
  contadoTransferencia?: number;
  diferenciaTarjeta?: number;
  diferenciaTransferencia?: number;
  sucursalId?: string;
  activo: boolean;
  createdAt: string;
  createdBy?: string;
  createdByNombre?: string;
  anuladoEn?: string;
  anuladoPor?: string;
}

export interface CajaDiaKpis {
  totalIngresos: number;
  totalEgresos: number;
  neto: number;
  efectivo: number;
  tarjeta: number;
  transferencia: number;
  ivaDeclarado: number;
  ivaNoDeclarado: number;
  movimientosActivos: number;
  /** Spec 021 */
  totalCostosAsociados: number;
  margenEstimado: number;
  ingresosConCosto: number;
  ingresosSinCosto: number;
}

/** Día | semana (lun–dom de la fecha) | mes | año | rango libre. Spec 022 C. */
export type CajaPeriodoModo = 'dia' | 'semana' | 'mes' | 'anio' | 'rango';

/** Punto para gráficas de rentabilidad (CSS, sin librería). */
export interface CajaChartBar {
  label: string;
  value: number;
  /** Clase CSS auxiliar (ok / egreso / warn). */
  tone?: 'ok' | 'egreso' | 'warn' | 'muted';
}

export interface CajaEgresoDesglose {
  categoria: CajaCategoria | 'sin_categoria';
  label: string;
  total: number;
}

/** Desglose de ingresos por categoría/servicio (spec 028). */
export interface CajaIngresoDesglose {
  categoria: CajaCategoria | 'sin_categoria';
  label: string;
  total: number;
  count: number;
}

/** Baño mínimo para refuerzo de ingresos sin caja (patrón owner-dashboard). */
export interface BanioIngresoRefuerzo {
  precio_total?: number;
  /** Marcado «Ya lo pagaron» sin movimiento de caja (2026-10-26). */
  pagado?: boolean;
  fecha_banio?: string;
  created_at?: string;
  estado?: string;
  cajaMovimientoId?: string;
  visitaId?: string;
  activo?: boolean;
}

/** Estancia pensión mínima para refuerzo ingresos sin caja (spec 031). */
export interface PensionIngresoRefuerzo {
  precio_total?: number;
  fecha_ingreso?: string;
  estado?: string;
  cajaMovimientoId?: string;
  cobradaEnVisitaId?: string;
  activo?: boolean;
}

/** Servicios del periodo que NO pasaron por caja (2026-10-26): se muestran aparte, no como ingreso. */
export interface ServiciosSinCajaResumen {
  /** Marcados como pagados pero sin cobro en caja (el dinero no está en el corte). */
  pagadosFueraDeCaja: { total: number; count: number };
  /** Aún sin cobrar (programados, en proceso o terminados sin pago). */
  porCobrar: { total: number; count: number };
}
