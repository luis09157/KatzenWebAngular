import { of, throwError, Subject } from 'rxjs';
import { FirebaseFunctionsService } from './firebase-functions.service';

/** Spec 154 — el login ya no espera a la función cuando el token trae el permiso. */
describe('FirebaseFunctionsService.syncMyClaims', () => {
  const logger = { warn: jasmine.createSpy('warn') };
  let llamadas: number;

  function crear(claims: Record<string, unknown>, respuesta: () => unknown) {
    llamadas = 0;
    const user = {
      uid: 'u1',
      metadata: { lastSignInTime: 'hoy' },
      getIdTokenResult: async () => ({ claims }),
      getIdToken: async () => 'token',
    };
    const fns = {
      httpsCallable: () => () => {
        llamadas++;
        return respuesta();
      },
    };
    const service = new FirebaseFunctionsService(
      { currentUser: Promise.resolve(user) } as any,
      fns as any,
      logger as any
    );
    return { service, user };
  }

  it('con el permiso en el token no espera a la función', async () => {
    const pendiente = new Subject<unknown>();
    const { service } = crear({ role: 'staff' }, () => pendiente);
    await expectAsync(service.syncMyClaims({ siYaTiene: 'staff' })).toBeResolvedTo(null);
    expect(llamadas).toBe(1);
  });

  it('sin el permiso en el token sí espera', async () => {
    const pendiente = new Subject<unknown>();
    const { service } = crear({}, () => pendiente);
    let listo = false;
    const espera = service.syncMyClaims({ siYaTiene: 'staff' }).then(() => (listo = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(listo).toBeFalse();
    pendiente.next({ success: true });
    pendiente.complete();
    await espera;
    expect(listo).toBeTrue();
  });

  it('login, selector y guard comparten una sola llamada', async () => {
    const { service } = crear({ role: 'staff' }, () => of({ success: true }));
    await service.syncMyClaims({ siYaTiene: 'staff' });
    await service.syncMyClaims({ siYaTiene: 'staff' });
    await new Promise((r) => setTimeout(r, 20));
    await service.syncMyClaims({ siYaTiene: 'staff' });
    expect(llamadas).toBe(1);
  });

  it('otro inicio de sesión vuelve a sincronizar', async () => {
    const { service, user } = crear({ role: 'staff' }, () => of({ success: true }));
    await service.syncMyClaims({ siYaTiene: 'staff' });
    await new Promise((r) => setTimeout(r, 20));
    user.metadata.lastSignInTime = 'mañana';
    await service.syncMyClaims({ siYaTiene: 'staff' });
    expect(llamadas).toBe(2);
  });

  it('sin opciones llama siempre (cambio de contraseña del portal)', async () => {
    const { service } = crear({ role: 'staff' }, () => of({ success: true }));
    await service.syncMyClaims();
    await service.syncMyClaims();
    expect(llamadas).toBe(2);
  });

  it('dueño con contraseña temporal en el token espera la confirmación', async () => {
    const pendiente = new Subject<unknown>();
    const { service } = crear({ role: 'client', clienteId: 'c1', mustChangePassword: true }, () => pendiente);
    let listo = false;
    void service.syncMyClaims({ siYaTiene: 'client' }).then(() => (listo = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(listo).toBeFalse();
  });

  it('avisa al terminar aunque la función falle, y la siguiente vuelve a intentar', async () => {
    const { service } = crear({ role: 'staff' }, () => throwError(() => new Error('red')));
    const alTerminar = jasmine.createSpy('alTerminar');
    await service.syncMyClaims({ siYaTiene: 'staff', alTerminar });
    await new Promise((r) => setTimeout(r, 20));
    expect(alTerminar).toHaveBeenCalledTimes(1);
    await service.syncMyClaims({ siYaTiene: 'staff' });
    expect(llamadas).toBe(2);
  });
});
