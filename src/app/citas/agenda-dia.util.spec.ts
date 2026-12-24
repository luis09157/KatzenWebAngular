import { agendaDelDia, horaDeCita } from './agenda-dia.util';

describe('agendaDelDia (spec 138)', () => {
  const hoy = '2026-12-24';
  it('agrupa las citas de hoy por veterinario, en orden de hora, sin canceladas ni otros días', () => {
    const cols = agendaDelDia(
      [
        { id: 'a', fecha_cita_iso: hoy, hora: '16:00', veterinario: 'Dra. Ramírez' },
        { id: 'b', fecha_cita_iso: hoy, hora: '9:00', veterinario: 'Dra. Ramírez' },
        { id: 'c', fecha_cita_iso: hoy, hora: '11:00', veterinario: 'Dr. Leal' },
        { id: 'd', fecha_cita_iso: hoy, hora: '12:00' },
        { id: 'e', fecha_cita_iso: hoy, hora: '10:00', veterinario: 'Dr. Leal', estado: 'cancelada' },
        { id: 'f', fecha_cita_iso: '2026-12-25', hora: '10:00', veterinario: 'Dr. Leal' },
      ],
      hoy,
    );
    expect(cols.map((c) => [c.veterinario, c.filas.map((f) => f.id)])).toEqual([
      ['Dr. Leal', ['c']],
      ['Dra. Ramírez', ['b', 'a']],
      ['Sin asignar', ['d']],
    ]);
  });
  it('lee la hora de «hora» o de fecha_hora', () => {
    expect(horaDeCita({ hora: '9:05' })).toBe('09:05');
    expect(horaDeCita({ fecha_hora: '2026-12-24T17:30:00' })).toBe('17:30');
    expect(horaDeCita({})).toBe('');
  });
});
