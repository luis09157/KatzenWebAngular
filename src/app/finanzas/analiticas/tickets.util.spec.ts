import { MovimientoAnalitico } from './analiticas.util';
import { armarTickets, filtrarTickets } from './tickets.util';

const mov = (p: Partial<MovimientoAnalitico>): MovimientoAnalitico => ({
  id: 'm1',
  tipo: 'ingreso',
  monto: 100,
  metodoPago: 'efectivo',
  ivaDeclarado: false,
  concepto: 'x',
  fecha: '2026-12-10',
  activo: true,
  createdAt: '2026-12-10T18:00:00.000Z',
  ...p,
});

describe('historial de tickets (spec 160)', () => {
  it('muestra los renglones de Eleventa y su folio', () => {
    const [t] = armarTickets(
      [
        mov({
          monto: 600,
          origenPdv: 'eleventa',
          concepto: 'Eleventa folio 45: …',
          lineas: [
            { nombre: '1-Baño', cantidad: 3.5, precio: 100 },
            { nombre: 'Croquetas', cantidad: 2, precio: 125 },
          ],
        }),
      ],
      [],
      '2026-12-01',
      '2026-12-31'
    );
    expect(t.folio).toBe('45');
    expect(t.renglones).toEqual([
      { texto: 'Baño', monto: 350 },
      { texto: '2 × Croquetas', monto: 250 },
    ]);
  });

  it('junta los pagos de un ticket de la web, resta devoluciones y respeta las fechas', () => {
    const visita: any = {
      id: 'v1',
      cliente: 'Ana',
      folio: 'KV-1',
      lineas: [{ descripcion: 'Consulta', monto: 250, cantidad: 1 }],
    };
    const tickets = armarTickets(
      [
        mov({ id: 'a', visitaId: 'v1', monto: 200 }),
        mov({ id: 'b', visitaId: 'v1', monto: 50, metodoPago: 'tarjeta' }),
        mov({ id: 'c', visitaId: 'v1', tipo: 'egreso', monto: 30 }),
        mov({ id: 'd', fecha: '2026-11-30' }),
      ],
      [visita],
      '2026-12-01',
      '2026-12-31'
    );
    expect(tickets.length).toBe(1);
    expect([tickets[0].total, tickets[0].devuelto, tickets[0].metodos]).toEqual([250, 30, 'Efectivo y Tarjeta']);
    expect(filtrarTickets(tickets, 'consúlta').length).toBe(1);
    expect(filtrarTickets(tickets, 'vacuna').length).toBe(0);
  });
});
