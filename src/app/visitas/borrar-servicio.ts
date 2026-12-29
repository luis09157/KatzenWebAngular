import { KatzenSwal } from '../core/ui/katzen-swal';
import { mostrarFalla } from '../core/ui/mensajes';
import { MENSAJE_SERVICIO_COBRADO } from './ticket-atomico.util';
import { VisitasService } from './visitas.service';

export interface TicketAlBorrar {
  /** Frase para la pregunta «¿Borrar…?» (vacía si no está en un ticket). */
  aviso: string;
  /** Llamar justo antes de borrar el servicio. */
  quitar: () => Promise<void>;
}

/**
 * Spec 155 — antes de preguntar «¿Borrar?». Devuelve null (y ya avisó) si el servicio está cobrado.
 * Antes el baño, la cita o la consulta se borraba y su cargo se quedaba en el ticket.
 * @param ruta nodo del servicio, p. ej. `Katzen/Banios/abc`.
 */
export async function ticketAlBorrar(visitas: VisitasService, ruta: string): Promise<TicketAlBorrar | null> {
  let ticket: Awaited<ReturnType<VisitasService['ticketConServicio']>>;
  try {
    ticket = await visitas.ticketConServicio(ruta);
  } catch (error) {
    await mostrarFalla(error, 'revisar el ticket');
    return null;
  }
  if (!ticket) return { aviso: '', quitar: async () => undefined };
  if (ticket.conCobros) {
    await KatzenSwal.fire({ icon: 'info', title: 'Ya está cobrado', text: MENSAJE_SERVICIO_COBRADO });
    return null;
  }
  return {
    aviso: ' También se quitará del ticket abierto.',
    quitar: () => visitas.quitarServicioDelTicket(ticket.visitaId, ruta),
  };
}
