import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { Visita } from '../../visitas/visitas.models';
import { MovimientoAnalitico } from './analiticas.util';
import { TicketHistorial, armarTickets, filtrarTickets } from './tickets.util';

type FiltroTickets = 'hoy' | 'semana' | 'mes' | 'fecha' | 'rango';

@Component({
  selector: 'app-historial-tickets',
  templateUrl: './historial-tickets.component.html',
  styleUrls: ['./historial-tickets.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistorialTicketsComponent implements OnChanges {
  @Input() movimientos: MovimientoAnalitico[] = [];
  @Input() visitas: Visita[] = [];
  @Input() hoy = '';

  readonly filtros: ReadonlyArray<{ id: FiltroTickets; label: string }> = [
    { id: 'hoy', label: 'Hoy' },
    { id: 'semana', label: 'Esta semana' },
    { id: 'mes', label: 'Este mes' },
    { id: 'fecha', label: 'Una fecha' },
    { id: 'rango', label: 'De… a…' },
  ];
  filtro: FiltroTickets = 'hoy';
  fecha = '';
  desde = '';
  hasta = '';
  busqueda = '';
  visibles = 50;
  abierto = '';
  tickets: TicketHistorial[] = [];
  total = 0;
  porMetodo = '';

  ngOnChanges(): void {
    this.fecha ||= this.hoy;
    this.desde ||= `${this.hoy.slice(0, 7)}-01`;
    this.hasta ||= this.hoy;
    this.recalcular();
  }

  elegir(filtro: FiltroTickets): void {
    this.filtro = filtro;
    this.reiniciar();
  }

  reiniciar(): void {
    this.visibles = 50;
    this.abierto = '';
    this.recalcular();
  }

  rango(): [string, string] {
    if (this.filtro === 'fecha') return [this.fecha, this.fecha];
    if (this.filtro === 'rango') {
      return this.desde <= this.hasta ? [this.desde, this.hasta] : [this.hasta, this.desde];
    }
    if (this.filtro === 'mes') return [`${this.hoy.slice(0, 7)}-01`, `${this.hoy.slice(0, 7)}-31`];
    if (this.filtro === 'semana') {
      const [y, m, d] = this.hoy.split('-').map(Number);
      const lunes = new Date(y, m - 1, d);
      lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
      const iso = `${lunes.getFullYear()}-${String(lunes.getMonth() + 1).padStart(2, '0')}-${String(lunes.getDate()).padStart(2, '0')}`;
      return [iso, this.hoy];
    }
    return [this.hoy, this.hoy];
  }

  private recalcular(): void {
    const [desde, hasta] = this.rango();
    this.tickets = filtrarTickets(armarTickets(this.movimientos, this.visitas, desde, hasta), this.busqueda);
    this.total = this.tickets.reduce((a, t) => a + t.total - t.devuelto, 0);
    const metodos = new Map<string, number>();
    for (const t of this.tickets) metodos.set(t.metodos, (metodos.get(t.metodos) || 0) + t.total - t.devuelto);
    this.porMetodo = [...metodos].map(([k, v]) => `${k} ${this.dinero(v)}`).join(' · ');
  }

  alternar(clave: string): void {
    this.abierto = this.abierto === clave ? '' : clave;
  }

  dinero(n: number): string {
    return `$${(Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  dia(iso: string): string {
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  }

  hora(momento: string): string {
    const d = new Date(momento);
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
  }

  resumen(t: TicketHistorial): string {
    return t.renglones.map((r) => r.texto).join(', ');
  }

  porClave(_: number, t: TicketHistorial): string {
    return t.clave;
  }
}
