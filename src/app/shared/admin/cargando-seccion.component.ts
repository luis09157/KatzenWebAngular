import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type CargandoSeccionTipo = 'lista' | 'panel' | 'tarjetas' | 'formulario' | 'numero';

/**
 * Spec 154 — hueco gris con la forma de lo que viene, mientras llegan los datos de UNA sección.
 * El título y los botones de la página se pintan de inmediato; esto solo ocupa el lugar de los datos.
 * Para guardar, cobrar o borrar se sigue usando `LoadingService`.
 */
@Component({
  selector: 'app-cargando-seccion',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cargando-seccion.component.html',
  styleUrls: ['./cargando-seccion.component.scss'],
  host: { '[class.cs-en-linea]': "tipo === 'numero'" },
})
export class CargandoSeccionComponent {
  /** `lista` va dentro de un panel que ya se ve; `panel` trae su propia tarjeta. */
  @Input() tipo: CargandoSeccionTipo = 'lista';
  @Input() filas = 5;
  /** Lo que lee el lector de pantalla. */
  @Input() etiqueta = 'Cargando';

  get huecos(): number[] {
    return Array.from({ length: Math.max(1, this.filas) }, (_, i) => i);
  }
}
