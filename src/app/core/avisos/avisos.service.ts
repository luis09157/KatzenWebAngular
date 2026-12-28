import { Injectable } from '@angular/core';
import { avisoBreve } from '../ui/aviso-breve';
import { KatzenSwal } from '../ui/katzen-swal';
import { mostrarFalla } from '../ui/mensajes';

/**
 * Spec 139 — mensajes que distinguen qué pasó. Desde la spec 149 todos son ventanas (modales):
 * - listo: se guardó.
 * - aviso: algo para tomar en cuenta (por acabarse, caduca pronto).
 * - revisa: un dato que la usuaria tiene que corregir.
 * - error: `mostrarFalla` decide si fue dato, conexión, permiso o falla del sistema.
 */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  listo(titulo: string, mensaje?: string): void {
    void avisoBreve(titulo, mensaje);
  }

  aviso(titulo: string, mensaje?: string): void {
    void KatzenSwal.fire({ icon: 'info', title: titulo, text: mensaje });
  }

  revisa(mensaje: string, titulo = 'Revisa este dato'): void {
    void KatzenSwal.fire({ icon: 'warning', title: titulo, text: mensaje });
  }

  async error(error: unknown, contexto: string, reintentar?: () => unknown): Promise<void> {
    const r = await mostrarFalla(error, contexto, { reintentar: !!reintentar });
    if (reintentar && r.isConfirmed) await reintentar();
  }
}
