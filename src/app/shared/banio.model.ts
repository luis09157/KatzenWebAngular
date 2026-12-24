import { DomicilioDatos } from '../domicilios/domicilio.models';

export interface Banio {
  id?: string;
  paciente_id: string;
  paciente?: string; // Nombre del paciente
  cliente_id: string;
  cliente?: string; // Nombre del cliente

  // Información del servicio
  fecha_banio: string;
  hora_banio: string;
  tipo_servicio:
    | 'baño_básico'
    | 'baño_completo'
    | 'corte_pelo'
    | 'corte_uñas'
    | 'deslanado'
    | 'tratamiento_especial'
    | 'rasurado_higienico'
    | 'baño_medicado'
    | 'baño_con_corte'
    | 'baño'
    | 'baño_con_deslanado'
    | 'cepillado'
    | 'baño_con_cepillado';
  estado: 'programado' | 'en_proceso' | 'completado' | 'cancelado';
  prioridad: 'baja' | 'media' | 'alta' | 'urgente';

  // Detalles del servicio
  observaciones?: string;
  productos_utilizados?: string[];
  alergias_conocidas?: string[];
  comportamiento?: 'tranquilo' | 'nervioso' | 'agresivo' | 'cooperativo';

  // Información del peluquero
  peluquero_id: string;
  peluquero?: string; // Nombre del peluquero

  // Precios y pagos
  precio_base: number;
  servicios_adicionales?: Array<{
    servicio: string;
    precio: number;
  }>;
  precio_total: number;
  pagado: boolean;
  metodo_pago?: 'efectivo' | 'tarjeta' | 'transferencia';
  /** Spec 107 — baño a domicilio (aditivo; la app lo ignora). null al quitarlo. */
  domicilio?: DomicilioDatos | null;
  /** Link opcional a `Katzen/Caja/Movimientos/{id}` (spec 014). */
  cajaMovimientoId?: string;
  /** Spec 032 — ticket de visita unificado. */
  visitaId?: string;
  /** Spec 022 — tamaño para defaults de costo/precio (aditivo; móvil ignora). XL = extra grande. */
  tamano_perro?: 'pequeno' | 'mediano' | 'grande' | 'xl';
  /** Costo estimado del servicio (default por tamaño u override). */
  costoEstimado?: number;
  /** Plantilla de costo opcional (021/022). */
  plantillaCostoId?: string;

  // Tiempos estimados
  duracion_estimada: number; // en minutos
  tiempo_inicio?: string;
  tiempo_fin?: string;
  /** Spec 143 — cuándo llegó la mascota a la clínica (ms; aditivo, la app lo ignora). */
  llegada_at?: number;
  /** Spec 143 — cuándo se avisó al dueño que está lista (ms; aditivo, la app lo ignora). */
  avisado_at?: number;

  // Sistema
  activo: boolean;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by?: string;
}

export interface TipoServicio {
  id?: string;
  nombre: string;
  descripcion: string;
  precio_base: number;
  duracion_estimada: number; // en minutos
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductoPeluqueria {
  id?: string;
  nombre: string;
  descripcion: string;
  tipo: 'shampoo' | 'acondicionador' | 'tratamiento' | 'herramienta' | 'otro';
  marca: string;
  precio: number;
  stock: number;
  activo: boolean;
  created_at: string;
  updated_at: string;
}
