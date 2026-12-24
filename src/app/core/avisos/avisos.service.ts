import { Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { ErrorMessagesService } from '../error-messages.service';
import { AvisoToastComponent, DatosAviso } from './aviso-toast.component';
import { clasificarError, TipoAviso } from './avisos.util';

const DURACION: Record<TipoAviso, number | undefined> = {
  listo: 3000,
  aviso: 6000,
  revisa: 7000,
  conexion: 8000,
  sistema: undefined, // se queda hasta que la cierren
};

/**
 * Spec 139 — avisos que no estorban (no bloquean la pantalla como las ventanas) y que distinguen:
 * - listo: se guardó.
 * - aviso: algo para tomar en cuenta (por acabarse, caduca pronto).
 * - revisa: un dato que la usuaria tiene que corregir.
 * - conexion / sistema: falló algo que no es culpa de la usuaria.
 */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  constructor(
    private snack: MatSnackBar,
    private errorMessages: ErrorMessagesService,
  ) {}

  listo(titulo: string, mensaje?: string): void {
    this.mostrar({ tipo: 'listo', titulo, mensaje });
  }

  aviso(titulo: string, mensaje?: string): void {
    this.mostrar({ tipo: 'aviso', titulo, mensaje });
  }

  revisa(mensaje: string, titulo = 'Revisa este dato'): void {
    this.mostrar({ tipo: 'revisa', titulo, mensaje });
  }

  /**
   * Muestra el error según su tipo. Las fallas de sistema se anotan en Diagnóstico (vía
   * ErrorMessagesService) y, si hay `reintentar`, ofrecen el botón.
   */
  async error(error: unknown, contexto: string, reintentar?: () => unknown): Promise<void> {
    const enLinea = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const c = clasificarError(error, enLinea);
    if (c.tipo !== 'revisa') {
      // Registra en Diagnóstico (hook de ErrorMessagesService); el texto genérico no se usa.
      this.errorMessages.getUserMessage(error, contexto);
    }
    const ref = this.mostrar({
      tipo: c.tipo,
      titulo: c.titulo,
      mensaje: c.mensaje,
      accion: reintentar && c.tipo !== 'revisa' ? 'Reintentar' : undefined,
    });
    if (reintentar && c.tipo !== 'revisa') {
      try {
        await firstValueFrom(ref.onAction());
        await reintentar();
      } catch {
        /* cerrado sin reintentar */
      }
    }
  }

  private mostrar(datos: DatosAviso) {
    return this.snack.openFromComponent(AvisoToastComponent, {
      data: datos,
      duration: DURACION[datos.tipo],
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
      panelClass: ['aviso27-panel'],
      // El contenedor del snackbar anuncia el texto; las fallas, con prioridad.
      politeness: datos.tipo === 'sistema' || datos.tipo === 'conexion' ? 'assertive' : 'polite',
    });
  }
}
