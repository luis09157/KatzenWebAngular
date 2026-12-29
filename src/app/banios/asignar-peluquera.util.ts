import { StaffUsuarioLike } from '../shared/admin/staff-picker.models';
import { filterStaffUsuarios } from '../shared/admin/staff-picker.util';
import { Peluquera } from './banio-rapido.util';
import { yaEntregado } from './banio-mesas.util';

export interface OpcionPeluquera extends Peluquera {
  /** Mascotas que ya tiene a esa misma hora. */
  ocupadaCon: string[];
}

export interface OpcionesPeluquera {
  /** Peluquería, quien bañó hace poco y las veterinarias. */
  sugeridas: OpcionPeluquera[];
  /** El resto del personal activo. */
  otras: OpcionPeluquera[];
}

type FilaBanio = Record<string, unknown>;

const texto = (v: unknown): string => String(v || '').trim();

const clave = (p: Peluquera): string => p.id || p.nombre.toLowerCase();

function esDe(p: Peluquera, fila: FilaBanio): boolean {
  const id = texto(fila['peluquero_id']);
  return id && p.id ? id === p.id : texto(fila['peluquero']).toLowerCase() === p.nombre.toLowerCase();
}

/**
 * Spec 158 — quién puede bañar: peluquería, quien bañó hace poco y las veterinarias, que hacen de todo sin
 * cambiar de perfil. El resto del personal va aparte; si no hay nadie de los primeros, sale todo.
 */
export function personalQueBana(
  usuarios: StaffUsuarioLike[],
  recientes: Peluquera[]
): { sugeridas: Peluquera[]; otras: Peluquera[] } {
  if (!usuarios.length) return { sugeridas: recientes, otras: [] };
  const persona = (u: StaffUsuarioLike): Peluquera => ({
    id: texto(u.id),
    nombre: texto(u.nombre) || texto(u.correo) || 'Sin nombre',
  });
  const activos = filterStaffUsuarios(usuarios, 'all').map(persona);
  const peluqueria = filterStaffUsuarios(usuarios, 'peluquero').map(persona);
  const veterinarias = filterStaffUsuarios(usuarios, 'doctor').map(persona);
  // De las recientes solo quien sigue activa; las de registros viejos sin cuenta se conservan por nombre.
  const deAntes = recientes
    .filter((r) => !r.id || activos.some((a) => a.id === r.id))
    .map((r) => activos.find((a) => (r.id ? a.id === r.id : a.nombre.toLowerCase() === r.nombre.toLowerCase())) || r);
  const sugeridas = [...new Map([...peluqueria, ...deAntes, ...veterinarias].map((p) => [clave(p), p])).values()];
  const otras = activos.filter((a) => !sugeridas.some((s) => clave(s) === clave(a)));
  return sugeridas.length ? { sugeridas, otras } : { sugeridas: otras, otras: [] };
}

/** Spec 157 — a quién se le puede asignar este baño y con quién está ocupada a esa hora. */
export function opcionesPeluquera(
  usuarios: StaffUsuarioLike[],
  recientes: Peluquera[],
  banio: FilaBanio,
  filas: readonly FilaBanio[]
): OpcionesPeluquera {
  const mismaHora = filas.filter(
    (f) =>
      f['id'] !== banio['id'] &&
      f['fecha_banio_iso'] === banio['fecha_banio_iso'] &&
      f['hora_orden'] === banio['hora_orden'] &&
      f['estado'] !== 'cancelado' &&
      f['estado'] !== 'completado' &&
      !yaEntregado(f)
  );
  const opcion = (p: Peluquera): OpcionPeluquera => ({
    ...p,
    ocupadaCon: mismaHora.filter((f) => esDe(p, f)).map((f) => texto(f['paciente']) || 'otra mascota'),
  });
  const { sugeridas, otras } = personalQueBana(usuarios, recientes);
  return { sugeridas: sugeridas.map(opcion), otras: otras.map(opcion) };
}
