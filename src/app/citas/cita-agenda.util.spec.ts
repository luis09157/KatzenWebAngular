import {
  rangoBusquedaEmpalme,
  fechaLocalCita,
  CITA_DURACION_DEFAULT_MIN,
  findVeterinarioOverlap,
  intervalsOverlap,
  resolveCitaStartMs,
  resolveDuracionMinutos,
} from './cita-agenda.util';
import { MOCK_CITA, MOCK_CLIENTE, MOCK_MASCOTA } from '../core/testing/mock-data';

describe('cita-agenda.util', () => {
  describe('resolveDuracionMinutos', () => {
    it('usa default 30 si falta o es inválido', () => {
      expect(resolveDuracionMinutos({})).toBe(CITA_DURACION_DEFAULT_MIN);
      expect(resolveDuracionMinutos({ duracion_minutos: 2 })).toBe(CITA_DURACION_DEFAULT_MIN);
      expect(resolveDuracionMinutos({ duracion_minutos: 'abc' })).toBe(CITA_DURACION_DEFAULT_MIN);
    });

    it('respeta duración válida', () => {
      expect(resolveDuracionMinutos({ duracion_minutos: 45 })).toBe(45);
      expect(resolveDuracionMinutos({ duracion_minutos: '60' })).toBe(60);
    });
  });

  describe('intervalsOverlap', () => {
    it('detecta solape y adyacencia sin solape', () => {
      expect(intervalsOverlap(0, 30, 15, 45)).toBeTrue();
      expect(intervalsOverlap(0, 30, 30, 60)).toBeFalse();
      expect(intervalsOverlap(0, 30, 30, 30)).toBeFalse();
    });
  });

  describe('findVeterinarioOverlap', () => {
    const base = {
      ...MOCK_CITA,
      veterinario: 'Dra. Ana',
      fecha: '2026-09-01T10:00:00.000Z',
      hora: '10:00',
      duracion_minutos: 30,
      estado: 'pendiente',
      activo: true,
    };

    it('rechaza mismo vet en ventana solapada', () => {
      const existentes = [
        {
          id: 'otra',
          veterinario: 'Dra. Ana',
          fecha: '2026-09-01T10:15:00.000Z',
          hora: '10:15',
          duracion_minutos: 30,
          estado: 'confirmada',
          activo: true,
          cliente_id: MOCK_CLIENTE.id,
          paciente_id: MOCK_MASCOTA.id,
        },
      ];
      const conflicto = findVeterinarioOverlap({ ...base, id: 'nueva' }, existentes);
      expect(conflicto).toBeTruthy();
      expect(conflicto?.id).toBe('otra');
    });

    it('permite paralelo con otro veterinario', () => {
      const existentes = [
        {
          id: 'otra',
          veterinario: 'Dr. Luis',
          fecha: '2026-09-01T10:00:00.000Z',
          hora: '10:00',
          duracion_minutos: 30,
          estado: 'pendiente',
          activo: true,
        },
      ];
      expect(findVeterinarioOverlap({ ...base, id: 'nueva' }, existentes)).toBeNull();
    });

    it('ignora canceladas e inactivas', () => {
      const existentes = [
        {
          id: 'cancel',
          veterinario: 'Dra. Ana',
          fecha: '2026-09-01T10:00:00.000Z',
          hora: '10:00',
          duracion_minutos: 30,
          estado: 'cancelada',
          activo: true,
        },
        {
          id: 'baja',
          veterinario: 'Dra. Ana',
          fecha: '2026-09-01T10:00:00.000Z',
          hora: '10:00',
          duracion_minutos: 30,
          estado: 'pendiente',
          activo: false,
        },
      ];
      expect(findVeterinarioOverlap({ ...base, id: 'nueva' }, existentes)).toBeNull();
    });

    it('excluye la misma cita al editar', () => {
      const existentes = [{ ...base, id: 'mock-cita-001' }];
      expect(findVeterinarioOverlap({ ...base, id: 'mock-cita-001' }, existentes)).toBeNull();
    });
  });

  describe('resolveCitaStartMs', () => {
    it('combina fecha ISO y hora', () => {
      const ms = resolveCitaStartMs({
        fecha: '2026-09-01T00:00:00.000Z',
        hora: '14:30',
      });
      expect(ms).not.toBeNull();
      const d = new Date(ms!);
      expect(d.getHours()).toBe(14);
      expect(d.getMinutes()).toBe(30);
    });
  });
});

describe('fechaLocalCita (2026-10-27)', () => {
  it('usa el día local de `fecha` aunque `fecha_hora` viejo diga el día UTC', () => {
    const local = new Date(2026, 9, 28, 18, 0);
    const cita = { fecha: local.toISOString(), fecha_hora: local.toISOString().slice(0, 16) };
    expect(fechaLocalCita(cita)).toBe('2026-10-28');
  });

  it('sin `fecha` usa `fecha_hora`', () => {
    expect(fechaLocalCita({ fecha_hora: '2026-10-28T18:00' })).toBe('2026-10-28');
  });
});

describe('rangoBusquedaEmpalme (spec 125)', () => {
  const inicio = Date.parse('2026-11-17T17:00:00.000Z'); // 11:00 a. m. en Monterrey
  const { desde, hasta } = rangoBusquedaEmpalme(inicio);
  const dentro = (f: string) => f >= desde && f <= hasta;

  it('incluye citas del mismo día, del día anterior y del siguiente', () => {
    expect(dentro('2026-11-17T16:30:00.000Z')).toBeTrue();
    expect(dentro('2026-11-16T23:00:00.000Z')).toBeTrue();
    expect(dentro('2026-11-18T20:00:00.000Z')).toBeTrue();
  });

  it('incluye una cita guardada solo con el día', () => {
    expect(dentro('2026-11-17')).toBeTrue();
  });

  it('deja fuera citas de otras semanas', () => {
    expect(dentro('2026-11-10T17:00:00.000Z')).toBeFalse();
    expect(dentro('2026-11-25T17:00:00.000Z')).toBeFalse();
  });
});
