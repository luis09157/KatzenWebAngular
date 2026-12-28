import Swal, { SweetAlertOptions, SweetAlertResult } from 'sweetalert2';
import { ErrorDeDato } from '../avisos/avisos.util';
import { ErrorMessagesService } from '../error-messages.service';
import { mostrarFalla } from './mensajes';

describe('mostrarFalla (149)', () => {
  let fire: jasmine.Spy;
  let anotar: jasmine.Spy;
  const ultimo = () => fire.calls.mostRecent().args[0] as SweetAlertOptions;

  beforeEach(() => {
    fire = spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: false } as SweetAlertResult);
    anotar = jasmine.createSpy('alMostrarError');
    ErrorMessagesService.alMostrarError = anotar;
  });
  afterEach(() => (ErrorMessagesService.alMostrarError = null));

  it('un dato equivocado sale como alerta y no se anota como falla', async () => {
    await mostrarFalla(new ErrorDeDato('El veterinario ya tiene una cita en ese horario.'), 'guardar cita');
    expect(ultimo()).toEqual(
      jasmine.objectContaining({ icon: 'warning', text: 'El veterinario ya tiene una cita en ese horario.' })
    );
    expect(anotar).not.toHaveBeenCalled();
  });

  it('algo que quedó a medias se muestra como alerta pero sí se anota', async () => {
    await mostrarFalla(new ErrorDeDato('Ajústalo a mano en Inventario.', true), 'borrar visita');
    expect(ultimo().icon).toBe('warning');
    expect(anotar).toHaveBeenCalledTimes(1);
  });

  it('sin internet es alerta, no error', async () => {
    await mostrarFalla({ code: 'unavailable', message: 'offline' }, 'cargar citas', { reintentar: true });
    expect(ultimo()).toEqual(
      jasmine.objectContaining({
        icon: 'warning',
        title: 'No se pudieron cargar las citas',
        confirmButtonText: 'Reintentar',
      })
    );
    expect((ultimo().customClass as { popup: string }).popup).toContain('kz-msg--alerta');
  });

  it('sin permiso es información', async () => {
    await mostrarFalla({ code: 'PERMISSION_DENIED', message: 'permission_denied' }, 'borrar visita');
    expect(ultimo().icon).toBe('info');
  });

  it('solo una falla real sale en rojo, dice qué falló y que no fue la usuaria', async () => {
    await mostrarFalla(new TypeError('x is undefined'), 'guardar cita');
    expect(ultimo().icon).toBe('error');
    expect(ultimo().title).toBe('No se pudo guardar la cita');
    expect(ultimo().text).toContain('No fue un error tuyo');
    expect(anotar).toHaveBeenCalledTimes(1);
  });
});
