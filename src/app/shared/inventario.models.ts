// ==================== TIPOS Y ENUMS ====================
export type CategoriaProducto =
  'medicamento' | 'vacuna' | 'quirurgico' | 'alimento' | 'peluqueria' | 'diagnostico' | 'accesorio';

export type UnidadMedida =
  | 'unidad'
  | 'ml'
  | 'gr'
  | 'kg'
  | 'litro'
  | 'caja'
  | 'paquete'
  | 'tableta'
  | 'capsula'
  | 'frasco'
  | 'dosis'
  /** Spec 139 — aditivas. */
  | 'ampolleta'
  | 'pieza'
  | 'bolsa'
  | 'sobre';

export type TipoMovimiento = 'entrada' | 'salida' | 'ajuste' | 'merma' | 'devolucion' | 'transferencia';

export type EstadoLote = 'vigente' | 'por_vencer' | 'vencido' | 'agotado';

export type EstadoOrden = 'borrador' | 'enviada' | 'parcial' | 'recibida' | 'cancelada';

export type FormaPagoProveedor = 'contado' | 'credito_15' | 'credito_30' | 'credito_60';

export type TipoAlerta = 'stock_bajo' | 'por_caducar' | 'caducado' | 'punto_reorden';

export type PrioridadAlerta = 'baja' | 'media' | 'alta' | 'critica';
export type EstadoAlerta = 'pendiente' | 'en_proceso' | 'resuelta' | 'ignorada';
export type TipoConteo = 'completo' | 'ciclico' | 'aleatorio';
export type EstadoConteo = 'en_proceso' | 'completado' | 'cancelado';

// ==================== PRODUCTO ====================
export interface Producto {
  id?: string;
  codigo_barras: string;
  nombre: string;
  descripcion: string;
  categoria: CategoriaProducto;
  subcategoria: string;
  marca: string;
  presentacion: string;
  unidad_medida: UnidadMedida;
  stock_actual: number;
  stock_minimo: number;
  stock_maximo: number;
  punto_reorden: number;
  ubicacion_almacen: string;
  requiere_refrigeracion: boolean;
  lote_actual?: string;
  fecha_caducidad?: string;
  fecha_caducidad_alerta_dias: number;
  precio_compra: number;
  precio_venta: number;
  margen_ganancia: number;
  /** Control interno (no CFDI). Precio al público incluye IVA si true. */
  iva_aplicable: boolean;
  /** Tasa % IVA (0 o 16 típicos MX). Opcional/aditivo; default según categoría. */
  tasa_iva?: number;
  proveedor_principal_id: string;
  proveedores_alternos: string[];
  requiere_receta: boolean;
  controlado: boolean;
  activo: boolean;
  imagen_url?: string;
  created_at: string;
  updated_at: string;
  /**
   * Solo preview UI del POS (055). Ausente en RTDB.
   * Si true, **no** escribir a `Katzen/Inventario/Productos` ni `registrarSalida`.
   */
  soloDemo?: boolean;
  /** Origen de muestra. Solo `'pos_preview'` en mocks locales. */
  origen?: 'pos_preview';
  /** Riel visual del POS para ítems `soloDemo`. No aplica a catálogo real. */
  rielPos?: 'petshop' | 'consulta' | 'peluqueria';
  /**
   * Spec 064: si false, el POS no lo ofrece (uso interno).
   * `getProductos()` sigue filtrando `activo !== false`; el import pone ambos en sync.
   */
  visiblePos?: boolean;
  /** Marcado a mano como insumo de la clínica; la migración de Eleventa lo respeta. */
  usoInterno?: boolean;
  /** Spec 146 — lo dio de alta quien no pone precios: no se ofrece en Cobrar hasta que administración le ponga precio. */
  falta_precio?: boolean;
  /** Spec 139 — se compra por «frasco» (unidad_compra) que trae N (contenido_por_unidad) de la unidad de uso (unidad_medida). */
  unidad_compra?: string;
  contenido_por_unidad?: number;
  /** Spec 139 — ficha de medicamento (opcional). */
  principio_activo?: string;
  concentracion?: string;
  especies?: string[];
  via_administracion?: string;
  /** Spec 064: importado desde eleventa. Opcional / aditivo. */
  origenPdv?: 'eleventa';
  /** Código Eleventa (`CODIGO`) — EAN, KTZ, VAC, BACO. No usar como key RTDB. */
  pdvCodigo?: string;
  /** Entero Eleventa `PRODUCTOS.ID`. Nunca como key Firebase. */
  pdvId?: number;
  /** Paquete vendido como un SKU en mostrador (kits VAC/Paq). */
  esKit?: boolean;
  /** BOM: componentes a explotar para bajar stock real (fase 4 POS). */
  kitComponentes?: { codigo: string; cantidad: number }[];
}

export interface ProductoFormData {
  visiblePos?: boolean;
  usoInterno?: boolean;
  codigo_barras: string;
  nombre: string;
  descripcion: string;
  categoria: CategoriaProducto;
  subcategoria: string;
  marca: string;
  presentacion: string;
  unidad_medida: UnidadMedida;
  stock_minimo: number;
  stock_maximo: number;
  punto_reorden: number;
  ubicacion_almacen: string;
  requiere_refrigeracion: boolean;
  fecha_caducidad_alerta_dias: number;
  precio_compra: number;
  precio_venta: number;
  iva_aplicable: boolean;
  /** Aditivo: tasa % cuando iva_aplicable. */
  tasa_iva?: number;
  proveedor_principal_id: string;
  requiere_receta: boolean;
  controlado: boolean;
  /** Spec 043 — URL Storage opcional. */
  imagen_url?: string;
  /** Spec 069 — solo UI de alta; se escribe en `stock_actual` (campo existente). */
  stock_inicial?: number;
  /** Spec 146 — lo dio de alta quien no pone precios: no se ofrece en Cobrar hasta que administración le ponga precio. */
  falta_precio?: boolean;
  /** Spec 139 — se compra por «frasco» (unidad_compra) que trae N (contenido_por_unidad) de la unidad de uso (unidad_medida). */
  unidad_compra?: string;
  contenido_por_unidad?: number;
  /** Spec 139 — ficha de medicamento (opcional). */
  principio_activo?: string;
  concentracion?: string;
  especies?: string[];
  via_administracion?: string;
  /** Spec 139 — caducidad y lote de la existencia inicial (alta). */
  fecha_caducidad?: string;
  lote_actual?: string;
}

// ==================== LOTE ====================
export interface Lote {
  id?: string;
  producto_id: string;
  numero_lote: string;
  fecha_ingreso: string;
  fecha_caducidad: string;
  cantidad_inicial: number;
  cantidad_actual: number;
  proveedor_id: string;
  precio_compra_lote: number;
  numero_factura: string;
  estado: EstadoLote;
  created_at: string;
}

// ==================== MOVIMIENTO ====================
export interface Movimiento {
  id?: string;
  tipo: TipoMovimiento;
  producto_id: string;
  lote_id?: string;
  cantidad: number;
  cantidad_anterior: number;
  cantidad_nueva: number;
  motivo: string;
  costo_unitario: number;
  costo_total: number;
  paciente_id?: string;
  historial_clinico_id?: string;
  venta_id?: string;
  /** Spec 022 — link opcional a movimiento de caja (venta→caja). */
  cajaMovimientoId?: string;
  /** Spec 042 — ticket de visita del día. */
  visitaId?: string;
  usuario_responsable_id: string;
  orden_compra_id?: string;
  observaciones: string;
  documento_soporte_url?: string;
  /** Spec 139 — datos del lote recibido (aditivo). */
  lote_numero?: string;
  fecha_caducidad?: string;
  proveedor_id?: string;
  numero_factura?: string;
  /** Spec 156 — salidas: de qué lotes salió, para regresarlo ahí si se devuelve (aditivo). */
  lotes?: { id: string; cantidad: number }[];
  created_at: string;
}

// ==================== ORDEN DE COMPRA ====================
export interface OrdenCompra {
  id?: string;
  folio: string;
  proveedor_id: string;
  proveedor?: string;
  fecha_orden: string;
  fecha_entrega_esperada: string;
  fecha_entrega_real?: string;
  estado: EstadoOrden;
  items: ItemOrdenCompra[];
  subtotal: number;
  iva: number;
  total: number;
  forma_pago: FormaPagoProveedor;
  pagada: boolean;
  /** Spec 022 Fase E — link opcional a egreso de caja al recibir OC. */
  cajaMovimientoId?: string;
  usuario_solicita_id: string;
  usuario_solicita?: string;
  usuario_autoriza_id?: string;
  usuario_autoriza?: string;
  observaciones: string;
  created_at: string;
  updated_at?: string;
}

export interface ItemOrdenCompra {
  producto_id: string;
  producto_nombre?: string;
  cantidad_solicitada: number;
  cantidad_recibida: number;
  precio_unitario: number;
  subtotal: number;
}

export type OrdenCompraFormData = Omit<OrdenCompra, 'id' | 'folio' | 'created_at' | 'updated_at'>;

// ==================== PROVEEDOR ====================
export interface Proveedor {
  id?: string;
  razon_social: string;
  nombre_comercial: string;
  rfc: string;
  contacto_nombre: string;
  contacto_telefono: string;
  contacto_email: string;
  direccion: string;
  ciudad: string;
  estado: string;
  codigo_postal: string;
  productos_suministra: string[];
  dias_entrega: number;
  condiciones_pago: string;
  calificacion: number;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProveedorFormData {
  razon_social: string;
  nombre_comercial: string;
  rfc: string;
  contacto_nombre: string;
  contacto_telefono: string;
  contacto_email: string;
  direccion: string;
  ciudad: string;
  estado: string;
  codigo_postal: string;
  dias_entrega: number;
  condiciones_pago: string;
  productos_suministra?: string[];
  calificacion?: number;
}

// ==================== ALERTA ====================
export interface Alerta {
  id?: string;
  tipo: TipoAlerta;
  prioridad: PrioridadAlerta;
  producto_id: string;
  producto_nombre?: string;
  lote_id?: string;
  mensaje: string;
  fecha_alerta: string;
  fecha_resolucion?: string;
  estado: EstadoAlerta;
  usuario_asignado_id?: string;
  created_at: string;
}

// ==================== CONTEO ====================
export interface ConteoFisico {
  id?: string;
  folio: string;
  fecha_conteo: string;
  tipo: TipoConteo;
  estado: EstadoConteo;
  items: ItemConteo[];
  usuario_responsable_id: string;
  usuario_responsable?: string;
  total_diferencias: number;
  valor_diferencias: number;
  created_at: string;
}

export interface ItemConteo {
  producto_id: string;
  producto_nombre?: string;
  stock_sistema: number;
  stock_fisico: number;
  diferencia: number;
  ajuste_realizado: boolean;
  observaciones: string;
}

// ==================== ESTADÍSTICAS ====================
export interface EstadisticasInventario {
  total_productos: number;
  /** Compat: mismo valor que invertido_costo (Σ stock × precio_compra). */
  valor_total_inventario: number;
  /** Capital invertido a costo de compra — spec 022. */
  invertido_costo: number;
  /** Valuación a precio de venta — spec 022. */
  valor_precio_venta: number;
  /** valor_precio_venta − invertido_costo (margen potencial de stock, no utilidad de caja). */
  margen_potencial: number;
  productos_bajo_stock: number;
  productos_por_caducar: number;
  productos_caducados: number;
  productos_sin_movimiento_30dias: number;
  categorias_resumen: {
    categoria: CategoriaProducto;
    cantidad_productos: number;
    valor_total: number;
  }[];
}
