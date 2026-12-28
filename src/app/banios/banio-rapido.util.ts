/** Spec 146 — alta rápida de baño: «repetir lo último» y el registro que se guarda. Funciones puras. */
import { formatLocalDate, normalizeFechaIso } from '../core/utils/periodo-filtro.util';
import { Banio } from '../shared/banio.model';
import { tienePeluquera } from './banio-mesas.util';
import { ordenarServiciosBanio, serviciosExtraDeBanio } from './banio-tipos-servicio.util';
import { PrefillCapturaRapidaBanio } from './banio-captura-rapida.util';
import { TamanoPerroBanio } from '../finanzas/defaults-banio.models';

type Fila = Record<string, any>;

export interface UltimoBanio {
  servicios: string[];
  precio: number;
  fechaIso: string;
}

/** El baño más reciente de la mascota: uno terminado, o uno de días pasados que nadie cerró. */
export function ultimoBanioDe(
  banios: readonly Fila[],
  pacienteId: string,
  hoyIso = formatLocalDate(new Date())
): UltimoBanio | null {
  const fecha = (b: Fila): string => normalizeFechaIso(b['fecha_banio_iso'] || b['fecha_banio'] || b['created_at']) || '';
  let ultimo: Fila | null = null;
  for (const b of banios) {
    if (b['paciente_id'] !== pacienteId || b['activo'] === false || b['estado'] === 'cancelado' || !b['tipo_servicio']) {
      continue;
    }
    if (b['estado'] !== 'completado' && fecha(b) >= hoyIso) continue;
    if (!ultimo || fecha(b) > fecha(ultimo)) ultimo = b;
  }
  if (!ultimo) return null;
  return {
    servicios: [String(ultimo['tipo_servicio']), ...serviciosExtraDeBanio(ultimo)],
    precio: Number(ultimo['precio_total']) || 0,
    fechaIso: fecha(ultimo),
  };
}

export interface Peluquera {
  id: string;
  nombre: string;
}

/** Quienes han bañado en los últimos días, primero la más reciente: así se elige con un toque. */
export function peluquerasRecientes(banios: readonly Fila[], desdeIso: string, maximo = 6): Peluquera[] {
  const fecha = (b: Fila): string => normalizeFechaIso(b['fecha_banio_iso'] || b['fecha_banio']) || '';
  const vistas = new Map<string, Peluquera>();
  const recientes = banios
    .filter((b) => b['activo'] !== false && fecha(b) >= desdeIso && tienePeluquera(b))
    .sort((a, b) => fecha(b).localeCompare(fecha(a)));
  for (const b of recientes) {
    const id = String(b['peluquero_id'] || '').trim();
    const nombre = String(b['peluquero'] || '').trim();
    const clave = id || nombre.toLowerCase();
    if (nombre && !/^(n\/p|sin asignar)$/i.test(nombre) && !vistas.has(clave)) vistas.set(clave, { id, nombre });
    if (vistas.size === maximo) break;
  }
  return [...vistas.values()];
}

export interface MascotaParaBanio {
  id: string;
  nombre: string;
  clienteId: string;
  cliente: string;
  alergias: string[];
  tamano: TamanoPerroBanio | '';
}

/** El registro que guarda el alta rápida: los mismos campos que el diálogo de «Nuevo baño». */
export function datosBanioRapido(
  mascota: MascotaParaBanio,
  cuando: PrefillCapturaRapidaBanio,
  servicios: string[],
  precio: number | null,
  costoEstimado: number | null = null,
  peluquera: Peluquera | null = null
): Omit<Banio, 'id' | 'created_at' | 'updated_at'> {
  const [principal, ...extras] = ordenarServiciosBanio(servicios);
  const total = Number(precio) > 0 ? Math.round(Number(precio) * 100) / 100 : 0;
  return {
    ...cuando,
    paciente_id: mascota.id,
    paciente: mascota.nombre,
    cliente_id: mascota.clienteId,
    cliente: mascota.cliente,
    tipo_servicio: principal as Banio['tipo_servicio'],
    servicios_adicionales: extras.map((servicio) => ({ servicio, precio: 0 })),
    precio_base: total,
    precio_total: total,
    observaciones: '',
    alergias_conocidas: mascota.alergias,
    productos_utilizados: [],
    peluquero_id: peluquera?.id || '',
    peluquero: peluquera?.nombre || '',
    activo: true,
    created_by: 'system',
    ...(mascota.tamano ? { tamano_perro: mascota.tamano } : {}),
    // Igual que el diálogo: el costo interno solo se guarda si es menor que el precio.
    ...(costoEstimado && costoEstimado > 0 && costoEstimado < total ? { costoEstimado } : {}),
  };
}

export function tamanoDeMascota(p: Fila | null | undefined): TamanoPerroBanio | '' {
  const t = String(p?.['tamano_perro'] || p?.['tamano'] || '').toLowerCase();
  if (t === 'pequeno' || t === 'chico') return 'pequeno';
  if (t === 'mediano' || t === 'grande' || t === 'xl') return t;
  return t === 'gigante' || t === 'extra' || t === 'extragrande' ? 'xl' : '';
}
