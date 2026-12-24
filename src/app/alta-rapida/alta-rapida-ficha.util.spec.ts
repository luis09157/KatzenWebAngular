import { MOTIVOS_LLEGADA, avisosLlegada, motivoSugerido, proximaDosis, textoVacuna, vacunasPorVencer } from './alta-rapida-ficha.util';

describe('alta-rapida-ficha.util (spec 145)', () => {
  const hoy = '2026-12-24';

  it('seis motivos, cada uno con su color', () => {
    expect(MOTIVOS_LLEGADA.map((m) => m.id)).toEqual(['consulta', 'vacuna', 'banio', 'pension', 'compra', 'cita']);
  });

  it('lee la próxima dosis con los nombres de campo viejos y nuevos', () => {
    expect(proximaDosis({ proximaAplicacion: '2027-01-05T10:00:00' })).toBe('2027-01-05');
    expect(proximaDosis({ proxima_dosis: '2027-02-01' })).toBe('2027-02-01');
    expect(proximaDosis({})).toBe('');
  });

  it('vacunas vencidas o por vencer en 30 días; solo la aplicación más reciente de cada una', () => {
    const v = vacunasPorVencer(
      [
        { nombre_vacuna: 'Rabia', fecha_aplicacion: '2025-12-01', proximaAplicacion: '2026-12-01' },
        { nombre_vacuna: 'Rabia', fecha_aplicacion: '2026-12-02', proximaAplicacion: '2027-12-02' },
        { nombre_vacuna: 'Triple felina', fecha_aplicacion: '2026-01-05', proxima_dosis: '2027-01-05' },
        { nombre_vacuna: 'Leucemia', fecha_aplicacion: '2026-01-01', proximaAplicacion: '2026-12-20' },
        { nombre_vacuna: 'Séxtuple', proximaAplicacion: '2027-06-01' },
      ],
      hoy
    );
    expect(v).toEqual([
      { nombre: 'Leucemia', fecha: '2026-12-20', dias: -4 },
      { nombre: 'Triple felina', fecha: '2027-01-05', dias: 12 },
    ]);
  });

  it('alergias sin «Ninguna» y sin repetir', () => {
    expect(avisosLlegada({ alergias: ['Penicilina', 'penicilina ', 'Ninguna'] }, [], hoy).alergias).toEqual(['Penicilina']);
    expect(avisosLlegada({ alergiasTexto: 'Pollo, polen' }, [], hoy).alergias).toEqual(['Pollo', 'polen']);
    expect(avisosLlegada(null, [], hoy)).toEqual({ alergias: [], vacunas: [] });
  });

  it('textos y motivo sugerido', () => {
    expect(textoVacuna({ nombre: 'Rabia', fecha: hoy, dias: 0 })).toBe('Rabia: vence hoy');
    expect(textoVacuna({ nombre: 'Rabia', fecha: '', dias: 12 })).toBe('Rabia: vence en 12 días');
    expect(textoVacuna({ nombre: 'Rabia', fecha: '', dias: -1 })).toBe('Rabia: venció hace 1 día');
    expect(motivoSugerido({ alergias: [], vacunas: [{ nombre: 'Rabia', fecha: '', dias: 3 }] })).toBe('vacuna');
    expect(motivoSugerido({ alergias: ['x'], vacunas: [] })).toBeNull();
  });
});
