import {
  folioTicketDesdeNumero,
  folioVisibleTicket,
  maxFolioDelDia,
  siguienteContadorFolio,
  siguienteFolioTicketDia,
  ymdDesdeFechaIso,
} from './folio-ticket-visita.util';

describe('folio-ticket-visita.util (spec 071)', () => {
  it('secuencia del día: primer ticket y siguientes', () => {
    expect(siguienteFolioTicketDia('2026-09-04', [])).toBe('KV-20260904-001');
    expect(siguienteFolioTicketDia('2026-09-04', ['KV-20260904-001', 'KV-20260904-003'])).toBe('KV-20260904-004');
    expect(siguienteFolioTicketDia('2026-09-04', ['KV-20260903-099', 'abc'])).toBe('KV-20260904-001');
  });

  it('ignora fecha inválida', () => {
    expect(siguienteFolioTicketDia('', [])).toBe('');
    expect(ymdDesdeFechaIso('2026-09-04T18:00:00')).toBe('20260904');
  });

  it('folio visible recorta espacios', () => {
    expect(folioVisibleTicket('  KV-20260904-001  ')).toBe('KV-20260904-001');
    expect(folioVisibleTicket(null)).toBe('');
  });
});

describe('folio-ticket-visita.util (spec 124: contador)', () => {
  it('maxFolioDelDia toma el número más alto solo de ese día', () => {
    expect(maxFolioDelDia('20261117', ['KV-20261117-003', 'KV-20261117-010', 'KV-20261116-099', null, 'otro'])).toBe(
      10
    );
    expect(maxFolioDelDia('20261117', [])).toBe(0);
  });

  it('el contador sigue desde lo que ya existía ese día y nunca retrocede', () => {
    expect(siguienteContadorFolio(null, 0)).toBe(1);
    expect(siguienteContadorFolio(null, 10)).toBe(11);
    expect(siguienteContadorFolio(4, 10)).toBe(11);
    expect(siguienteContadorFolio(12, 10)).toBe(13);
    expect(siguienteContadorFolio('basura', 2)).toBe(3);
  });

  it('dos cobros seguidos sobre el contador sacan folios distintos', () => {
    const a = siguienteContadorFolio(null, 0);
    const b = siguienteContadorFolio(a, 0);
    expect(folioTicketDesdeNumero('20261117', a)).toBe('KV-20261117-001');
    expect(folioTicketDesdeNumero('20261117', b)).toBe('KV-20261117-002');
  });
});
