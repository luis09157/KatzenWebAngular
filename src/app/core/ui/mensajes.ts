/**
 * Spec 149 — qué decir cuando algo no se pudo hacer. Decide si fue un dato, la conexión, un permiso o
 * una falla del sistema, y solo esta última sale como error.
 */
import { SweetAlertResult } from 'sweetalert2';
import { ErrorMessagesService } from '../error-messages.service';
import { clasificarError } from '../avisos/avisos.util';
import { KatzenSwal } from './katzen-swal';

export interface OpcionesFalla {
  /** Título cuando falla el sistema o la conexión, p. ej. «No se subieron las fotos». */
  titulo?: string;
  /** Agrega el botón «Reintentar» (el resultado trae `isConfirmed`). */
  reintentar?: boolean;
  /** Frase extra al final, p. ej. qué sí quedó guardado. */
  nota?: string;
  /** Página pública y portal: quien lee es el dueño de la mascota, no el personal. */
  publico?: boolean;
}

const FALLA_PUBLICA = 'No fue un error tuyo. Intenta de nuevo en unos minutos o escríbenos por WhatsApp.';

const mensajes = new ErrorMessagesService();

/**
 * @param contexto acción que se intentaba («guardar cita») o la frase completa («No se pudo borrar el baño»).
 */
export function mostrarFalla(
  error: unknown,
  contexto: string,
  { titulo, reintentar, nota, publico }: OpcionesFalla = {}
): Promise<SweetAlertResult> {
  const enLinea = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const c = clasificarError(error, enLinea);
  const conNota = (texto: string) => (nota ? `${texto} ${nota}` : texto);

  if (c.tipo === 'revisa') {
    if ((error as { anotar?: boolean } | null)?.anotar) mensajes.registrar(error, contexto);
    return KatzenSwal.fire({ icon: 'warning', title: c.titulo, text: conNota(c.mensaje) });
  }

  // Lo que no es de dato se anota en Diagnóstico.
  mensajes.registrar(error, contexto);
  const queFue = titulo || mensajes.queNoSePudo(contexto);
  if (c.tipo === 'permiso') {
    return KatzenSwal.fireConLetrero(c.titulo, {
      icon: 'info',
      title: queFue,
      text: conNota(publico ? FALLA_PUBLICA : c.mensaje),
    });
  }
  const opciones = {
    title: queFue,
    text: conNota(publico && c.tipo === 'sistema' ? FALLA_PUBLICA : c.mensaje),
    showCancelButton: !!reintentar,
    confirmButtonText: reintentar ? 'Reintentar' : 'Entendido',
    cancelButtonText: 'Cerrar',
  };
  return c.tipo === 'conexion'
    ? KatzenSwal.fireConLetrero(c.titulo, { icon: 'warning', ...opciones }, 'alerta')
    : KatzenSwal.fire({ icon: 'error', ...opciones });
}
