import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { AngularFireAuth } from '@angular/fire/compat/auth';
import { Router, NavigationEnd } from '@angular/router';
import { ErrorHandler } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { RtdbMemoria } from '../testing/rtdb-memoria';
import { ErrorMessagesService } from '../error-messages.service';
import { DiagnosticoService, contarAccion } from './diagnostico.service';
import { ErrorGlobalHandler } from './error-global.handler';
import { diaLocal } from './diagnostico.util';

describe('DiagnosticoService (spec 134)', () => {
  let db: RtdbMemoria;
  let svc: DiagnosticoService;
  let eventos: Subject<unknown>;
  let usuario: BehaviorSubject<unknown>;
  let snack: jasmine.SpyObj<MatSnackBar>;
  const hoy = diaLocal();

  beforeEach(() => {
    db = new RtdbMemoria({ Katzen: {} });
    eventos = new Subject();
    usuario = new BehaviorSubject<unknown>({ uid: 'u1', displayName: 'Ana', email: 'ana@clinica.mx' });
    snack = jasmine.createSpyObj('MatSnackBar', ['open']);
    snack.open.and.returnValue({ onAction: () => of() } as any);
    TestBed.configureTestingModule({
      providers: [
        { provide: AngularFireDatabase, useValue: db.angularFire() },
        { provide: AngularFireAuth, useValue: { authState: usuario } },
        { provide: Router, useValue: { events: eventos } },
        { provide: MatSnackBar, useValue: snack },
        { provide: ErrorHandler, useClass: ErrorGlobalHandler },
      ],
    });
    svc = TestBed.inject(DiagnosticoService);
    spyOn(svc, 'rutaActual').and.returnValue('/admin/inventario/productos');
    svc.iniciar();
  });

  afterEach(() => svc.ngOnDestroy());

  const errores = () => Object.values((db.leer(`Katzen/Diagnostico/Errores/${hoy}`) || {}) as Record<string, any>);
  const esperar = () => new Promise((r) => setTimeout(r, 0));

  it('guarda un error limpio, con pantalla, pasos y quién', async () => {
    eventos.next(new NavigationEnd(1, '/admin/inicio', '/admin/inicio'));
    const r = svc.reportarError(new Error('No se pudo guardar el teléfono 8112345678'), 'no_controlado');
    await esperar();
    expect(r).toBeTruthy();
    const [e] = errores();
    expect(e).toEqual(jasmine.objectContaining({ tipo: 'no_controlado', pantalla: '/admin/inventario/productos', usuario: 'Ana' }));
    expect(e.mensaje).not.toContain('8112345678');
    expect(e.pasos).toEqual(['→ /admin/inicio']);
    expect(e.firma).toMatch(/^e/);
  });

  it('el mismo error en bucle se guarda una sola vez', async () => {
    for (let i = 0; i < 10; i++) svc.reportarError(new Error('bucle'));
    await esperar();
    expect(errores().length).toBe(1);
  });

  it('sin sesión o fuera del panel no guarda nada', async () => {
    usuario.next(null);
    expect(svc.reportarError(new Error('x'))).toBeNull();
    usuario.next({ uid: 'u1' });
    (svc.rutaActual as jasmine.Spy).and.returnValue('/portal/inicio');
    expect(svc.reportarError(new Error('y'))).toBeNull();
    await esperar();
    expect(errores().length).toBe(0);
  });

  it('si la base no deja escribir, no truena', async () => {
    db.fallarAlEscribir = /Diagnostico/;
    expect(() => svc.reportarError(new Error('z'))).not.toThrow();
    await expectAsync(svc.enviarUso()).toBeResolved();
  });

  it('cuenta pantallas, botones y acciones del negocio en una escritura', async () => {
    eventos.next(new NavigationEnd(1, '/admin/inicio', '/admin/inicio'));
    eventos.next(new NavigationEnd(2, '/admin/inicio', '/admin/inicio'));
    const b = document.createElement('button');
    b.innerHTML = '<mat-icon>upload_file</mat-icon> Importar / contar';
    document.body.appendChild(b);
    b.click();
    b.remove();
    contarAccion('Cobro registrado');
    contarAccion('Productos importados', 5);
    await svc.enviarUso();
    const uso = db.leer(`Katzen/Diagnostico/Uso/${hoy}`);
    expect(uso.pantallas).toEqual({ admin_inicio: 2 });
    expect(uso.acciones['admin_inventario_productos~Importar_contar']).toBe(1);
    expect(uso.acciones['negocio~Cobro_registrado']).toBe(1);
    expect(uso.acciones['negocio~Productos_importados']).toBe(5);
    expect(uso.usuarios).toEqual({ Ana: 1 });
  });

  it('si el envío de uso falla, lo guarda para el siguiente', async () => {
    contarAccion('Cobro registrado');
    db.fallarAlEscribir = /Uso/;
    await svc.enviarUso();
    db.fallarAlEscribir = null;
    contarAccion('Cobro registrado');
    await svc.enviarUso();
    expect(db.leer(`Katzen/Diagnostico/Uso/${hoy}/acciones`)['negocio~Cobro_registrado']).toBe(2);
  });

  it('los avisos de error que ve el personal también se registran', async () => {
    new ErrorMessagesService().getUserMessage(new Error('Sin conexión'), 'guardar producto');
    await esperar();
    expect(errores()[0]).toEqual(jasmine.objectContaining({ tipo: 'mostrado', mensaje: 'guardar producto: Sin conexión' }));
  });

  it('manejador global: registra en silencio y solo avisa cuando hay versión nueva', async () => {
    spyOn(console, 'error');
    const h = TestBed.inject(ErrorHandler);
    h.handleError(new TypeError('Cannot read properties of undefined'));
    expect(snack.open).not.toHaveBeenCalled();
    h.handleError(new Error('ChunkLoadError: Loading chunk 12 failed.'));
    expect(snack.open).toHaveBeenCalledWith(jasmine.stringMatching('versión nueva'), 'Recargar', jasmine.any(Object));
    await esperar();
    expect(errores().map((e) => e.tipo).sort()).toEqual(['no_controlado', 'version']);
  });

  it('el manejador global nunca lanza aunque Diagnóstico falle', () => {
    spyOn(console, 'error');
    spyOn(svc, 'reportarError').and.throwError('roto');
    expect(() => TestBed.inject(ErrorHandler).handleError(new Error('x'))).not.toThrow();
  });
});
