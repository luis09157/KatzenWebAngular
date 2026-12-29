import { MatDialogRef } from '@angular/material/dialog';
import { mostrarFalla } from './mensajes';

/** Función que guarda lo capturado; la pasa quien abre la ventana en `data.guardar`. */
export type GuardarDesdeVentana<T> = (valor: T) => Promise<unknown>;

const guardando = new WeakSet<object>();

/**
 * Spec 155 — guarda ANTES de cerrar. Antes la ventana se cerraba y se guardaba después: si algo no
 * pasaba (cita empalmada, sin internet) se perdía todo lo escrito.
 * Sin `guardar` se comporta como siempre: cierra y entrega el valor.
 */
export async function guardarYCerrar<T>(
  dialogRef: MatDialogRef<unknown>,
  valor: T,
  guardar: GuardarDesdeVentana<T> | null | undefined,
  contexto: string
): Promise<void> {
  if (!guardar) {
    dialogRef.close(valor);
    return;
  }
  if (guardando.has(dialogRef)) return; // doble clic
  guardando.add(dialogRef);
  try {
    await guardar(valor);
  } catch (error) {
    void mostrarFalla(error, contexto);
    return;
  } finally {
    guardando.delete(dialogRef);
  }
  dialogRef.close(valor);
}
