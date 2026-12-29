import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { provideAdminTestStubs } from '../core/testing/angularfire-stubs';
import { RtdbMemoria } from '../core/testing/rtdb-memoria';
import { BaniosPacienteService } from '../pacientes/banios-paciente.service';
import { BaniosService } from './banios.service';

describe('Mover un baño a un horario ocupado (spec 156)', () => {
  const FECHA = '2026-12-30';
  const banio = (paciente: string, hora: string, extra: object = {}) => ({
    paciente_id: paciente,
    paciente,
    fecha_banio: FECHA,
    hora_banio: hora,
    estado: 'programado',
    activo: true,
    ...extra,
  });
  let db: RtdbMemoria;
  let banios: BaniosService;

  beforeEach(() => {
    db = new RtdbMemoria({
      Katzen: {
        Banios: {
          b1: banio('Rocky', '10:00', { peluquero_id: 'paty' }),
          b2: banio('Nube', '11:00', { peluquero_id: 'paty' }),
          b3: banio('Rocky', '12:00'),
          b4: banio('Luna', '13:00', { estado: 'cancelado', peluquero_id: 'paty' }),
          b5: banio('Max', '9:00'),
          b6: banio('Kira', '09:00'),
        },
      },
    });
    TestBed.configureTestingModule({
      providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }],
    });
    banios = TestBed.inject(BaniosService);
  });

  const horaDe = (id: string) => db.leer(`Katzen/Banios/${id}/hora_banio`);

  it('no deja si quien baña ya está ocupada, ni desde la ficha de la mascota', async () => {
    const cambio = { fecha_banio: FECHA, hora_banio: '11:00' };
    await expectAsync(banios.actualizarBanio('b1', cambio)).toBeRejectedWithError(/ya tiene otro baño/);
    await expectAsync(TestBed.inject(BaniosPacienteService).actualizarBanioPaciente('b1', cambio)).toBeRejected();
    expect(horaDe('b1')).toBe('10:00');
  });

  it('no deja si la mascota ya tiene baño a esa hora', async () => {
    await expectAsync(banios.actualizarBanio('b1', { fecha_banio: FECHA, hora_banio: '12:00' })).toBeRejectedWithError(
      /Esta mascota ya tiene/
    );
  });

  it('sí deja en una hora libre o de un baño cancelado', async () => {
    await banios.actualizarBanio('b1', { fecha_banio: FECHA, hora_banio: '13:00' });
    expect(horaDe('b1')).toBe('13:00');
  });

  it('dice qué otras mascotas hay a esa hora para preguntar', async () => {
    const otras = (hora_banio: string) => banios.mascotasEnElNuevoHorario('b3', { fecha_banio: FECHA, hora_banio });
    expect(await otras('09:00')).toEqual(['Max', 'Kira']);
    expect(await otras('15:00')).toEqual([]);
  });

  it('cambiar el precio sin mover la hora no pregunta, aunque ya estuviera encimado', async () => {
    const cambio = { fecha_banio: FECHA, hora_banio: '09:00', precio_total: 300 };
    expect(await banios.mascotasEnElNuevoHorario('b5', cambio)).toEqual([]);
    await banios.actualizarBanio('b5', cambio);
    expect(db.leer('Katzen/Banios/b5/precio_total')).toBe(300);
  });

  it('cancelar un baño no revisa el horario y reactivarlo sí', async () => {
    const en11 = { fecha_banio: FECHA, hora_banio: '11:00' };
    await expectAsync(banios.actualizarBanio('b4', { ...en11, estado: 'cancelado' })).toBeResolved();
    await expectAsync(banios.actualizarBanio('b4', { ...en11, estado: 'programado' })).toBeRejected();
  });
});
