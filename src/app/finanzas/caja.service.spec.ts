import { CajaService } from './caja.service';
import { conceptoConfirmado } from './caja.models';
import { BanioIngresoRefuerzo } from './caja.models';

describe('CajaService desgloseIngresosPorServicio (spec 039)', () => {
  let service: CajaService;

  beforeEach(() => {
    service = new CajaService({} as any, {} as any);
  });

  it('excluye baños con visitaId del refuerzo aunque no tengan cajaMovimientoId', () => {
    const banios: BanioIngresoRefuerzo[] = [
      {
        precio_total: 250,
        fecha_banio: '2026-08-26',
        estado: 'completado',
        activo: true,
        visitaId: 'vis-ticket-1',
      },
      {
        precio_total: 180,
        fecha_banio: '2026-08-26',
        estado: 'completado',
        activo: true,
      },
    ];

    const rows = service.desgloseIngresosPorServicio([], 'dia', '2026-08-26', banios, []);
    const banioRow = rows.find((r) => r.categoria === 'banio');
    expect(banioRow?.total).toBe(180);
    expect(banioRow?.count).toBe(1);
  });

  it('incluye baño sin caja ni visita en refuerzo', () => {
    const banios: BanioIngresoRefuerzo[] = [
      {
        precio_total: 300,
        fecha_banio: '2026-08-26',
        estado: 'completado',
        activo: true,
        cajaMovimientoId: 'mov-directo',
      },
      {
        precio_total: 220,
        fecha_banio: '2026-08-26',
        estado: 'completado',
        activo: true,
      },
    ];

    const rows = service.desgloseIngresosPorServicio([], 'dia', '2026-08-26', banios, []);
    const banioRow = rows.find((r) => r.categoria === 'banio');
    expect(banioRow?.total).toBe(220);
    expect(banioRow?.count).toBe(1);
  });
});

describe('CajaService periodo año y Desde–Hasta', () => {
  const service = new CajaService({} as any, {} as any);

  it('año completo y rango en cualquier orden', () => {
    expect(service.rangoPeriodo('anio', '2025')).toEqual({ desde: '2025-01-01', hasta: '2025-12-31' });
    expect(service.rangoPeriodo('rango', '2025-03-31|2025-01-01')).toEqual({
      desde: '2025-01-01',
      hasta: '2025-03-31',
    });
    expect(service.rangoPeriodo('rango', '2025-03-31|')).toBeNull();
  });
});

describe('Gasto por revisar', () => {
  it('al confirmarlo se quita el aviso y se conserva la fecha estimada', () => {
    expect(conceptoConfirmado('⚠ POR REVISAR (Sin concepto claro) · Excel: x')).toBe('Excel: x');
    expect(conceptoConfirmado('⚠ POR REVISAR (Sin fecha válida, fecha estimada) · Excel: y')).toBe(
      'Excel: y (fecha estimada)'
    );
    expect(conceptoConfirmado('Renta')).toBe('Renta');
  });
});
