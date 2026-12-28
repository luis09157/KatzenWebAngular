import { prefillCapturaRapidaBanio } from './banio-captura-rapida.util';
import { datosBanioRapido, peluquerasRecientes, tamanoDeMascota, ultimoBanioDe } from './banio-rapido.util';

const HOY = '2026-12-23';

describe('banio-rapido.util (spec 146)', () => {
  it('repite el último baño hecho, con sus servicios extra', () => {
    const banio = (x: object) => ({ paciente_id: 'm1', estado: 'completado', tipo_servicio: 'baño', precio_total: 200, ...x });
    const ultimo = ultimoBanioDe(
      [
        banio({ fecha_banio: '2026-10-01' }),
        banio({
          fecha_banio: '2026-11-14',
          tipo_servicio: 'baño_con_corte',
          precio_total: 350,
          servicios_adicionales: [{ servicio: 'corte_uñas', precio: 0 }],
        }),
        banio({ fecha_banio: '2026-12-01', estado: 'cancelado' }),
        banio({ fecha_banio: HOY, estado: 'programado' }),
        banio({ fecha_banio: '2026-12-10', paciente_id: 'm2' }),
      ],
      'm1',
      HOY
    );
    expect(ultimo).toEqual({ servicios: ['baño_con_corte', 'corte_uñas'], precio: 350, fechaIso: '2026-11-14' });
    expect(ultimoBanioDe([], 'm1', HOY)).toBeNull();
  });

  it('guarda lo mismo que el diálogo: servicio completo primero y precio opcional', () => {
    const m = { id: 'm1', nombre: 'Molly', clienteId: 'c1', cliente: 'Karla', alergias: ['pollo'], tamano: 'grande' as const };
    const cuando = prefillCapturaRapidaBanio({ now: new Date(2026, 11, 23, 12, 5) });
    const d = datosBanioRapido(m, cuando, ['corte_uñas', 'baño'], 220.5, 90);
    expect(d).toEqual(
      jasmine.objectContaining({
        paciente_id: 'm1',
        cliente_id: 'c1',
        fecha_banio: HOY,
        hora_banio: '12:05',
        estado: 'programado',
        tipo_servicio: 'baño',
        servicios_adicionales: [{ servicio: 'corte_uñas', precio: 0 }],
        precio_total: 220.5,
        pagado: false,
        tamano_perro: 'grande',
        costoEstimado: 90,
        alergias_conocidas: ['pollo'],
      })
    );
    const sinPrecio = datosBanioRapido({ ...m, tamano: '' }, cuando, ['baño'], null, 90);
    expect(sinPrecio.precio_total).toBe(0);
    expect('costoEstimado' in sinPrecio || 'tamano_perro' in sinPrecio).toBeFalse();
  });

  it('entiende los tamaños viejos de la ficha', () => {
    expect(['chico', 'mediano', 'gigante', ''].map((t) => tamanoDeMascota({ tamano: t }))).toEqual(['pequeno', 'mediano', 'xl', '']);
  });

  it('ofrece a quienes bañaron hace poco, sin repetir, y guarda a la elegida', () => {
    const b = (peluquero_id: string, peluquero: string, fecha_banio: string) => ({ peluquero_id, peluquero, fecha_banio });
    const p = peluquerasRecientes(
      [b('p1', 'Ana', '2026-12-01'), b('p2', 'Bety', '2026-12-20'), b('p1', 'Ana', '2026-12-10'), b('', 'N/P', HOY), b('p3', 'Vieja', '2026-01-01')],
      '2026-10-24'
    );
    expect(p).toEqual([{ id: 'p2', nombre: 'Bety' }, { id: 'p1', nombre: 'Ana' }]);
    const m = { id: 'm1', nombre: 'Molly', clienteId: 'c1', cliente: 'Karla', alergias: [], tamano: '' as const };
    const d = datosBanioRapido(m, prefillCapturaRapidaBanio(), ['baño'], null, null, p[0]);
    expect([d.peluquero_id, d.peluquero]).toEqual(['p2', 'Bety']);
  });
});
