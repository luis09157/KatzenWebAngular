import { StaffUsuarioLike } from '../shared/admin/staff-picker.models';
import { filterStaffUsuarios } from '../shared/admin/staff-picker.util';
import { Peluquera } from './banio-rapido.util';
import { yaEntregado } from './banio-mesas.util';

export interface OpcionPeluquera extends Peluquera {
  /** Mascotas que ya tiene a esa misma hora. */
  ocupadaCon: string[];
}

export interface OpcionesPeluquera {
  /** Quienes normalmente bañan: perfil de peluquería o que bañaron hace poco. */
  sugeridas: OpcionPeluquera[];
  /** El resto del personal activo. */
  otras: OpcionPeluquera[];
}

type FilaBanio = Record<string, unknown>;

const texto = (v: unknown): string => String(v || '').trim();

function esDe(p: Peluquera, fila: FilaBanio): boolean {
  const id = texto(fila['peluquero_id']);
  return id && p.id ? id === p.id : texto(fila['peluquero']).toLowerCase() === p.nombre.toLowerCase();
}

/** Spec 157 — a quién se le puede asignar este baño. Si nadie tiene perfil de peluquería, sale todo el personal. */
export function opcionesPeluquera(
  usuarios: StaffUsuarioLike[],
  recientes: Peluquera[],
  banio: FilaBanio,
  filas: readonly FilaBanio[]
): OpcionesPeluquera {
  const persona = (u: StaffUsuarioLike): Peluquera => ({
    id: texto(u.id),
    nombre: texto(u.nombre) || texto(u.correo) || 'Sin nombre',
  });
  const activos = filterStaffUsuarios(usuarios, 'all').map(persona);
  const conPerfil = filterStaffUsuarios(usuarios, 'peluquero').map(persona);
  // De las recientes solo quien sigue activa; las de registros viejos sin cuenta se conservan por nombre.
  const deAntes = recientes
    .filter((r) => !r.id || activos.some((a) => a.id === r.id))
    .map((r) => activos.find((a) => (r.id ? a.id === r.id : a.nombre.toLowerCase() === r.nombre.toLowerCase())) || r);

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
  const clave = (p: Peluquera): string => p.id || p.nombre.toLowerCase();
  const sugeridas = [...new Map([...conPerfil, ...deAntes].map((p) => [clave(p), p])).values()];
  const otras = activos.filter((a) => !sugeridas.some((s) => clave(s) === clave(a)));
  return sugeridas.length
    ? { sugeridas: sugeridas.map(opcion), otras: otras.map(opcion) }
    : { sugeridas: otras.map(opcion), otras: [] };
}
