import { Directive, ElementRef, Input, OnChanges, OnDestroy } from '@angular/core';

/** Muestra una cifra contando desde la anterior hasta la nueva. */
@Directive({ selector: '[appCuentaArriba]' })
export class CuentaArribaDirective implements OnChanges, OnDestroy {
  @Input('appCuentaArriba') valor = 0;
  @Input() cuentaDinero = true;

  private actual = 0;
  private cuadro = 0;

  constructor(private el: ElementRef<HTMLElement>) {}

  ngOnChanges(): void {
    cancelAnimationFrame(this.cuadro);
    const desde = this.actual;
    const hasta = Number(this.valor) || 0;
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (quieto || desde === hasta) {
      this.pintar(hasta);
      return;
    }
    this.pintar(desde);
    const inicio = performance.now();
    const paso = (ahora: number) => {
      const p = Math.min(1, Math.max(0, (ahora - inicio) / 700));
      this.pintar(p === 1 ? hasta : desde + (hasta - desde) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) this.cuadro = requestAnimationFrame(paso);
    };
    this.cuadro = requestAnimationFrame(paso);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.cuadro);
  }

  private pintar(n: number): void {
    this.actual = n;
    const texto = Math.abs(n).toLocaleString('es-MX', { maximumFractionDigits: 0 });
    this.el.nativeElement.textContent = `${n <= -0.5 ? '−' : ''}${this.cuentaDinero ? '$' : ''}${texto}`;
  }
}
