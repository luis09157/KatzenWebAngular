/**
 * Mensaje breve de «listo»: ventana al centro que se cierra sola (spec 149; antes era un aviso suelto arriba).
 * Solo para confirmar que algo se guardó; lo que haya que leer o corregir va con `KatzenSwal`.
 */
import { KatzenSwal } from './katzen-swal';

export function avisoBreve(titulo: string, texto?: string, ms = 2200): Promise<unknown> {
  return KatzenSwal.fire({
    icon: 'success',
    title: titulo,
    text: texto || undefined,
    timer: ms,
    showConfirmButton: false,
  });
}
