/**
 * Spec 159 — mobiliario y equipo (activo fijo). RTDB: `Katzen/Finanzas/Equipo` (aditivo).
 * Es inversión: no entra a Inventario, ventas, gastos ni caja.
 */
export type TipoEquipo = 'medico' | 'peluqueria' | 'mobiliario' | 'electronico' | 'otro';
export type EstadoEquipo = 'en_uso' | 'reparacion' | 'guardado';

export interface EquipoClinica {
  id?: string;
  nombre: string;
  tipo: TipoEquipo;
  piezas: number;
  /** Lo que costó cada pieza. */
  costo: number;
  /** `yyyy-MM-dd`; vacío si no se sabe. */
  fechaCompra?: string;
  estado: EstadoEquipo;
  notas?: string;
  /** false = dado de baja. No se borra. */
  activo: boolean;
  /** Código con el que venía en Eleventa. */
  pdvCodigo?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

export type EquipoFormData = Pick<
  EquipoClinica,
  'nombre' | 'tipo' | 'piezas' | 'costo' | 'fechaCompra' | 'estado' | 'notas'
>;

export const TIPO_EQUIPO_LABELS: Record<TipoEquipo, string> = {
  medico: 'Equipo médico',
  peluqueria: 'Peluquería',
  mobiliario: 'Mobiliario',
  electronico: 'Electrónicos y clima',
  otro: 'Otro',
};
export const ESTADO_EQUIPO_LABELS: Record<EstadoEquipo, string> = {
  en_uso: 'En uso',
  reparacion: 'En reparación',
  guardado: 'Guardado',
};
export const TIPOS_EQUIPO = Object.keys(TIPO_EQUIPO_LABELS) as TipoEquipo[];
export const ESTADOS_EQUIPO = Object.keys(ESTADO_EQUIPO_LABELS) as EstadoEquipo[];

const centavos = (n: number): number => Math.round(n * 100) / 100;

/** Limpia lo que viene de RTDB o del formulario. */
export function normalizarEquipo(raw: Partial<EquipoClinica> | null | undefined, id?: string | null): EquipoClinica {
  const r = raw || {};
  return {
    ...r,
    ...(id ? { id } : {}),
    nombre: String(r.nombre || '').trim(),
    tipo: TIPOS_EQUIPO.includes(r.tipo as TipoEquipo) ? (r.tipo as TipoEquipo) : 'otro',
    piezas: Math.max(0, Math.round(Number(r.piezas) || 0)),
    costo: centavos(Math.max(0, Number(r.costo) || 0)),
    fechaCompra: String(r.fechaCompra || ''),
    estado: ESTADOS_EQUIPO.includes(r.estado as EstadoEquipo) ? (r.estado as EstadoEquipo) : 'en_uso',
    notas: String(r.notas || '').trim(),
    activo: r.activo !== false,
  };
}

export function totalEquipo(e: Pick<EquipoClinica, 'piezas' | 'costo'>): number {
  return centavos((Number(e.piezas) || 0) * (Number(e.costo) || 0));
}

export interface ResumenEquipo {
  invertido: number;
  articulos: number;
  piezas: number;
  enReparacion: number;
}

/** Solo cuenta lo que sigue en la clínica: lo dado de baja no suma. */
export function resumenEquipo(lista: EquipoClinica[]): ResumenEquipo {
  const vivos = lista.filter((e) => e.activo !== false);
  return {
    invertido: centavos(vivos.reduce((s, e) => s + totalEquipo(e), 0)),
    articulos: vivos.length,
    piezas: vivos.reduce((s, e) => s + (Number(e.piezas) || 0), 0),
    enReparacion: vivos.filter((e) => e.estado === 'reparacion').length,
  };
}

export function ordenarEquipo(lista: EquipoClinica[]): EquipoClinica[] {
  return [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true }));
}
