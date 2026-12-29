import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { AspectoCategoria, aspectoCategoria } from './categoria-aspecto.util';

/** Spec 152 — foto del producto o, si no tiene, el ícono y color de su categoría. */
@Component({
  selector: 'app-producto-icono',
  template: `
    <img *ngIf="imagen; else icono" [src]="imagen" alt="" draggable="false" decoding="async" loading="lazy" />
    <ng-template #icono>
      <span [style.background]="aspecto.fondo" [style.color]="aspecto.color">
        <mat-icon aria-hidden="true">{{ aspecto.icono }}</mat-icon>
      </span>
    </ng-template>
  `,
  styles: [
    `
      :host {
        display: block;
        flex: none;
        width: 44px;
        height: 44px;
      }
      img,
      span {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        border-radius: 10px;
        object-fit: cover;
        user-select: none;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductoIconoComponent {
  aspecto: AspectoCategoria = aspectoCategoria('');
  @Input() imagen: string | null | undefined;
  @Input() set categoria(valor: string | null | undefined) {
    this.aspecto = aspectoCategoria(valor);
  }
}
