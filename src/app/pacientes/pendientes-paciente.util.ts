/** Spec 155 — lo que una mascota dejó agendado y ya no va a pasar. */
type Fila = Record<string, unknown>;
type Nodo = Record<string, Fila> | null | undefined;

export interface AgendaPaciente {
  citas: Nodo;
  banios: Nodo;
  estancias: Nodo;
  recordatorios: Nodo;
}

const enCobro = (f: Fila) =>
  !!(f['visitaId'] || f['cajaMovimientoId'] || f['cobradaEnVisitaId'] || f['pagado'] === true);
const estado = (f: Fila) => String(f['estado'] || '').toLowerCase();

/**
 * Escrituras para cancelar lo pendiente. No toca lo ya hecho ni lo que está en un ticket (eso se
 * resuelve en Cobrar). `ocultar` = la mascota se borró: además sale de los listados.
 */
export function cancelarAgendaPaciente(
  agenda: AgendaPaciente,
  { motivo, ahora, ocultar }: { motivo: string; ahora: string; ocultar: boolean }
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  const cancelar = (ruta: string, nodo: Nodo, pendientes: string[], cancelado: string) => {
    for (const [id, f] of Object.entries(nodo || {})) {
      if (!f || f['activo'] === false || enCobro(f) || !pendientes.includes(estado(f))) continue;
      updates[`${ruta}/${id}/estado`] = cancelado;
      updates[`${ruta}/${id}/motivo_cancelacion`] = motivo;
      updates[`${ruta}/${id}/updated_at`] = ahora;
      if (ocultar) updates[`${ruta}/${id}/activo`] = false;
    }
  };
  cancelar('Katzen/Citas', agenda.citas, ['', 'pendiente', 'confirmada', 'programada'], 'cancelada');
  cancelar('Katzen/Banios', agenda.banios, ['', 'programado'], 'cancelado');
  cancelar('Katzen/Pension/Estancias', agenda.estancias, ['reservada', 'activa'], 'cancelada');
  for (const [id, r] of Object.entries(agenda.recordatorios || {})) {
    if (!r || r['activo'] === false || estado(r) === 'completado') continue;
    updates[`Katzen/Recordatorios/${id}/activo`] = false;
    updates[`Katzen/Recordatorios/${id}/updated_at`] = ahora;
  }
  return updates;
}
