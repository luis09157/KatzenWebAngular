import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AbrirAlTocarDirective, esToque } from './abrir-al-tocar.directive';

@Component({
  standalone: true,
  imports: [AbrirAlTocarDirective],
  template: `<table><tr id="fila" appAbrirAlTocar (abrirAlTocar)="abiertos = abiertos + 1"><td id="celda">Max</td><td><button id="btn">Editar</button></td></tr></table>`,
})
class PruebaComponent {
  abiertos = 0;
}

const clic = (tipo: string) => {
  const ev = new MouseEvent('click', { bubbles: true });
  Object.defineProperty(ev, 'pointerType', { value: tipo });
  return ev;
};

describe('AbrirAlTocarDirective (spec 137)', () => {
  it('un toque en la fila abre el detalle', () => {
    const f = TestBed.createComponent(PruebaComponent);
    f.detectChanges();
    f.nativeElement.querySelector('#celda').dispatchEvent(clic('touch'));
    expect(f.componentInstance.abiertos).toBe(1);
  });

  it('con mouse no hace nada (sigue el doble clic)', () => {
    const f = TestBed.createComponent(PruebaComponent);
    f.detectChanges();
    f.nativeElement.querySelector('#celda').dispatchEvent(clic('mouse'));
    expect(f.componentInstance.abiertos).toBe(0);
  });

  it('tocar un botón dentro de la fila no abre el detalle', () => {
    const f = TestBed.createComponent(PruebaComponent);
    f.detectChanges();
    f.nativeElement.querySelector('#btn').dispatchEvent(clic('touch'));
    expect(f.componentInstance.abiertos).toBe(0);
  });

  it('sin tipo de puntero decide por el tamaño de pantalla o el tipo de pantalla', () => {
    const ev = new MouseEvent('click');
    const ventana = (coarse: boolean, angosta: boolean) => ({ matchMedia: (q: string) => ({ matches: q.includes('coarse') ? coarse : angosta }) as MediaQueryList });
    expect(esToque(ev, ventana(true, false))).toBeTrue();
    expect(esToque(ev, ventana(false, true))).toBeTrue();
    expect(esToque(ev, ventana(false, false))).toBeFalse();
    expect(esToque(ev, null)).toBeFalse();
  });
});
