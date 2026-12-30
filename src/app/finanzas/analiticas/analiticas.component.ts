import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { CAJA_CATEGORIA_LABELS, CajaCategoria, CajaPeriodoModo } from '../caja.models';
import { Analiticas, MovimientoAnalitico, calcularAnaliticas } from './analiticas.util';

@Component({
  selector: 'app-finanzas-analiticas',
  templateUrl: './analiticas.component.html',
  styleUrls: ['./analiticas.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnaliticasComponent implements OnChanges {
  @Input() movimientos: MovimientoAnalitico[] = [];
  @Input() modo: CajaPeriodoModo = 'mes';
  @Input() rango: { desde: string; hasta: string } | null = null;
  @Input() hoy = '';
  @Input() titulo = '';

  datos: Analiticas | null = null;

  ngOnChanges(): void {
    this.datos = this.rango ? calcularAnaliticas(this.movimientos, this.modo, this.rango, this.hoy) : null;
  }

  dinero(n: number): string {
    const texto = Math.abs(n).toLocaleString('es-MX', { maximumFractionDigits: 0 });
    return `${n <= -0.5 ? '−' : ''}$${texto}`;
  }

  categoria(clave: string): string {
    return CAJA_CATEGORIA_LABELS[clave as CajaCategoria] || clave;
  }

  absoluto(n: number): number {
    return Math.abs(n);
  }

  porClave(_: number, fila: { clave: string }): string {
    return fila.clave;
  }
}
