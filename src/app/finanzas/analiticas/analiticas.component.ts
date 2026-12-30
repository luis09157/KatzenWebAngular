import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { CAJA_CATEGORIA_LABELS, CajaCategoria, CajaPeriodoModo } from '../caja.models';
import { Analiticas, MAX_DIAS_EN_GRAFICA, MovimientoAnalitico, calcularAnaliticas } from './analiticas.util';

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
  readonly maxDias = MAX_DIAS_EN_GRAFICA;

  fechaCorta(iso: string): string {
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  }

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
