import type { AngularFireDatabase } from '@angular/fire/compat/database';
import { ErrorDeDato } from '../core/avisos/avisos.util';
import { Banio } from '../shared/banio.model';

const RUTA_BANIOS = 'Katzen/Banios';

type DatosHorario = Partial<
  Pick<Banio, 'paciente_id' | 'paciente' | 'fecha_banio' | 'hora_banio' | 'peluquero_id' | 'estado' | 'activo'>
>;

/** «9:00» y «09:00» son la misma hora. */
const hora = (valor: unknown): string =>
  String(valor || '')
    .trim()
    .padStart(5, '0');

const apartaHorario = (b: DatosHorario): boolean => b.activo !== false && b.estado !== 'cancelado';

/** Por qué no cabe el baño en ese horario, o '' si está libre. `otros` son los baños de ese día. */
export function choqueDeHorarioBanio(banio: DatosHorario, otros: DatosHorario[]): string {
  if (!apartaHorario(banio)) return '';
  const mismaHora = otros.filter(
    (b) => apartaHorario(b) && b.fecha_banio === banio.fecha_banio && hora(b.hora_banio) === hora(banio.hora_banio)
  );
  if (banio.paciente_id && mismaHora.some((b) => b.paciente_id === banio.paciente_id)) {
    return 'Esta mascota ya tiene un baño ese día a esa hora. Elige otra hora.';
  }
  if (banio.peluquero_id && mismaHora.some((b) => b.peluquero_id === banio.peluquero_id)) {
    return 'Quien lo va a bañar ya tiene otro baño ese día a esa hora. Elige otra hora.';
  }
  return '';
}

/** ¿El cambio mueve el baño de lugar en la agenda? Cambiar solo el precio o las notas no cuenta. */
export function cambiaHorarioBanio(antes: DatosHorario, despues: DatosHorario): boolean {
  return (
    antes.fecha_banio !== despues.fecha_banio ||
    hora(antes.hora_banio) !== hora(despues.hora_banio) ||
    (antes.peluquero_id || '') !== (despues.peluquero_id || '') ||
    (!apartaHorario(antes) && apartaHorario(despues))
  );
}

async function baniosDelDia(db: AngularFireDatabase, fecha: string): Promise<(Banio & { id: string })[]> {
  const snap = await db.database.ref(RUTA_BANIOS).orderByChild('fecha_banio').equalTo(fecha).once('value');
  return Object.entries((snap.val() || {}) as Record<string, Banio>).map(([id, b]) => ({ ...b, id }));
}

/** Baño nuevo: lanza el motivo si el horario está ocupado. Solo lee los baños de ese día (spec 125). */
export async function revisarHorarioBanioNuevo(db: AngularFireDatabase, banio: DatosHorario): Promise<void> {
  const choque = choqueDeHorarioBanio(banio, await baniosDelDia(db, String(banio.fecha_banio || '')));
  if (choque) throw new ErrorDeDato(choque);
}

/**
 * Spec 156 — al editar: lanza el motivo si se mueve a un horario ocupado por la misma mascota o por quien
 * lo baña. Si a esa hora hay baños de otras mascotas, devuelve sus nombres para preguntar antes de guardar.
 */
export async function revisarHorarioBanioEditado(
  db: AngularFireDatabase,
  id: string,
  cambios: DatosHorario
): Promise<string[]> {
  if (!cambios.fecha_banio && !cambios.hora_banio) return [];
  const antes = (await db.database.ref(`${RUTA_BANIOS}/${id}`).once('value')).val() as Banio | null;
  if (!antes) return [];
  const despues = { ...antes, ...cambios };
  if (!cambiaHorarioBanio(antes, despues) || !apartaHorario(despues)) return [];
  const otros = (await baniosDelDia(db, despues.fecha_banio)).filter((b) => b.id !== id);
  const choque = choqueDeHorarioBanio(despues, otros);
  if (choque) throw new ErrorDeDato(choque);
  return otros
    .filter((b) => apartaHorario(b) && hora(b.hora_banio) === hora(despues.hora_banio))
    .map((b) => b.paciente || 'otra mascota');
}
