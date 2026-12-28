import Swal, { SweetAlertOptions, SweetAlertResult } from 'sweetalert2';
import {
  KatzenSwal,
  KATZEN_SWAL_CONFIRM,
  KATZEN_SWAL_CANCEL,
  KATZEN_SWAL_DANGER,
  escaparHtml,
  prepararMensaje,
  reiniciarMensajes,
  tipoDeMensaje,
} from './katzen-swal';

// Vale para TODA la suite: un mensaje que una prueba deja abierto no debe detener los de la siguiente.
afterEach(() => {
  Swal.close();
  reiniciarMensajes();
});

describe('katzen-swal (084 y 149)', () => {
  it('exporta los colores de marca', () => {
    expect(KATZEN_SWAL_CONFIRM).toBe('#0A969B');
    expect(KATZEN_SWAL_CANCEL).toBe('#64748b');
    expect(KATZEN_SWAL_DANGER).toBe('#b91c1c');
  });

  it('distingue el tipo de cada mensaje', () => {
    expect(tipoDeMensaje({ icon: 'success' })).toBe('listo');
    expect(tipoDeMensaje({ icon: 'info' })).toBe('info');
    expect(tipoDeMensaje({ icon: 'warning' })).toBe('alerta');
    expect(tipoDeMensaje({ icon: 'warning', showCancelButton: true })).toBe('pregunta');
    expect(tipoDeMensaje({ title: 'Precio', input: 'number' })).toBe('pregunta');
    expect(tipoDeMensaje({ icon: 'error', showCancelButton: true })).toBe('error');
  });

  it('nunca deja un aviso suelto', () => {
    const o = prepararMensaje({
      toast: true,
      position: 'top',
      icon: 'success',
      title: 'Ok',
      timer: 1000,
    } as SweetAlertOptions);
    expect(o.toast).toBeUndefined();
    expect(o.position).toBeUndefined();
    expect(o.timer).toBe(1800);
  });

  it('lo que hay que leer no se cierra solo y siempre trae botón', () => {
    const o = prepararMensaje({ icon: 'warning', title: 'Falta', timer: 1500, showConfirmButton: false });
    expect(o.timer).toBeUndefined();
    expect(o.showConfirmButton).toBeTrue();
    expect(o.confirmButtonText).toBe('Entendido');
  });

  it('el texto suelto no se interpreta como HTML', async () => {
    const fire = spyOn(Swal, 'fire').and.resolveTo({} as SweetAlertResult);
    await KatzenSwal.fire('Falta el precio', '<b>x</b>', 'warning');
    const o = fire.calls.mostRecent().args[0] as unknown as SweetAlertOptions;
    expect(o.text).toBe('<b>x</b>');
    expect(o.html).toBeUndefined();
    expect(escaparHtml('<b>')).toBe('&lt;b&gt;');
  });

  it('dos mensajes por leer salen uno tras otro, y el repetido una sola vez', async () => {
    const cerrar: Array<(r: SweetAlertResult) => void> = [];
    const fire = spyOn(Swal, 'fire').and.callFake(
      (() => new Promise<SweetAlertResult>((r) => cerrar.push(r))) as never
    );
    const a = KatzenSwal.fire('Sin internet', 'Revisa', 'warning');
    const repetido = KatzenSwal.fire('Sin internet', 'Revisa', 'warning');
    const b = KatzenSwal.fire('Otro', 'Mensaje', 'warning');
    expect(fire).toHaveBeenCalledTimes(1);
    cerrar[0]({} as SweetAlertResult);
    await Promise.all([a, repetido]);
    await Promise.resolve();
    expect(fire).toHaveBeenCalledTimes(2);
    cerrar[1]({} as SweetAlertResult);
    await b;
  });

  it('pone el letrero del tipo arriba del título', async () => {
    const p = KatzenSwal.fire({ icon: 'warning', title: 'Falta el dueño' });
    const popup = Swal.getPopup()!;
    expect(popup.classList).toContain('kz-msg--alerta');
    expect(popup.querySelector('.kz-msg__tipo')?.textContent).toBe('Revisa esto');
    expect(popup.getAttribute('aria-labelledby')).toContain('kz-msg-tipo');
    Swal.close();
    await p;
  });
});
