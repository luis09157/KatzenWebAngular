import { ErrorHandler, Injectable, Injector, NgZone } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DiagnosticoService } from './diagnostico.service';
import { esErrorDeVersion, esRuido, mensajeDeError, pilaCorta } from './diagnostico.util';

/** No repetir el aviso más de una vez cada 20 s. */
const PAUSA_AVISO_MS = 20_000;

/**
 * Spec 134 — errores que se escapan (antes solo quedaban en la consola). Se registran en Diagnóstico
 * en silencio: muchos son inofensivos y un aviso cada vez asustaría. La excepción es cuando se
 * publicó una versión nueva y la página abierta ya no encuentra sus pedazos: ahí sí se ofrece
 * recargar, porque si no la pantalla se queda sin abrir.
 */
@Injectable()
export class ErrorGlobalHandler implements ErrorHandler {
  private ultimoAviso = 0;

  constructor(private readonly injector: Injector) {}

  handleError(error: unknown): void {
    // eslint-disable-next-line no-console
    console.error(error);
    try {
      const mensaje = mensajeDeError(error);
      if (esRuido(mensaje, pilaCorta(error))) return;
      this.injector.get(DiagnosticoService).reportarError(error, 'no_controlado');
      if (esErrorDeVersion(mensaje)) this.avisarVersionNueva();
    } catch {
      /* el manejador de errores nunca debe fallar */
    }
  }

  private avisarVersionNueva(): void {
    const ahora = Date.now();
    if (ahora - this.ultimoAviso < PAUSA_AVISO_MS) return;
    this.ultimoAviso = ahora;
    this.injector.get(NgZone).run(() => {
      const ref = this.injector
        .get(MatSnackBar)
        .open('Hay una versión nueva del sistema. Recarga para seguir.', 'Recargar', { duration: 0, panelClass: 'snack-diagnostico' });
      ref.onAction().subscribe(() => location.reload());
    });
  }
}
