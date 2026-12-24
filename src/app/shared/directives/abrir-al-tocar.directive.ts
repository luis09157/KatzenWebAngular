import { Directive, ElementRef, EventEmitter, HostListener, Output } from '@angular/core';

/** Elementos dentro de la fila que tienen su propia acción: tocarlos no abre el detalle. */
const CONTROLES = 'button, a, input, select, textarea, label, mat-checkbox, mat-slide-toggle, mat-select, .row-actions, [role="button"], [role="checkbox"], [role="menuitem"]';

/** ¿El clic viene de un dedo (o de una pantalla de celular)? */
export function esToque(ev: Event, win: Pick<Window, 'matchMedia'> | null = typeof window !== 'undefined' ? window : null): boolean {
  const tipo = (ev as PointerEvent).pointerType;
  if (tipo === 'touch' || tipo === 'pen') return true;
  if (tipo === 'mouse') return false;
  try {
    return !!win?.matchMedia?.('(pointer: coarse)').matches || !!win?.matchMedia?.('(max-width: 768px)').matches;
  } catch {
    return false;
  }
}

/**
 * Spec 137 — en celular no hay doble clic: las filas que abren su detalle con `(dblclick)` también
 * lo abren con un toque. En computadora no cambia nada (sigue el doble clic).
 *
 * `<tr (dblclick)="ver(row)" appAbrirAlTocar (abrirAlTocar)="ver(row)">`
 */
@Directive({ selector: '[appAbrirAlTocar]', standalone: true })
export class AbrirAlTocarDirective {
  @Output() readonly abrirAlTocar = new EventEmitter<Event>();

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  @HostListener('click', ['$event'])
  alClic(ev: Event): void {
    if (!esToque(ev)) return;
    const control = (ev.target as Element | null)?.closest?.(CONTROLES);
    if (control && control !== this.host.nativeElement && this.host.nativeElement.contains(control)) return;
    this.abrirAlTocar.emit(ev);
  }
}
