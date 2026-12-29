import { TestBed } from '@angular/core/testing';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { InventarioService } from '../../inventario/inventario.service';
import { edadParaMostrar, calcularEdadPaciente } from '../../pacientes/paciente-fecha.util';
import { cancelarAgendaPaciente } from '../../pacientes/pendientes-paciente.util';
import { PacientesService } from '../../pacientes/pacientes.service';
import { BaniosService } from '../../banios/banios.service';
import { lineasDeServicio, MENSAJE_SERVICIO_COBRADO, quitarServicioEnTicket } from '../../visitas/ticket-atomico.util';
import { ErrorDeDato } from '../avisos/avisos.util';
import { provideAdminTestStubs } from '../testing/angularfire-stubs';
import { RtdbMemoria } from '../testing/rtdb-memoria';
import Swal from '../ui/katzen-swal';
import { guardarYCerrar } from '../ui/guardar-y-cerrar';

describe('Revisión de altas, cambios y borrados (spec 155)', () => {
  describe('guardarYCerrar', () => {
    let ref: { close: jasmine.Spy };
    beforeEach(() => {
      ref = { close: jasmine.createSpy('close') };
      spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    });

    it('si no se pudo guardar, la ventana sigue abierta y se dice por qué', async () => {
      const guardar = jasmine.createSpy().and.rejectWith(new ErrorDeDato('Horario ocupado.'));
      await guardarYCerrar(ref as any, { a: 1 }, guardar, 'guardar cita');
      expect(ref.close).not.toHaveBeenCalled();
      expect((Swal.fire as jasmine.Spy).calls.mostRecent().args[0].text).toContain('Horario ocupado.');
    });

    it('guarda una sola vez aunque se dé doble clic y entrega lo capturado', async () => {
      const guardar = jasmine.createSpy().and.resolveTo('id');
      await Promise.all([1, 2].map(() => guardarYCerrar(ref as any, { a: 1 }, guardar, 'guardar cita')));
      expect(guardar).toHaveBeenCalledTimes(1);
      expect(ref.close).toHaveBeenCalledOnceWith({ a: 1 });
    });

    it('sin función de guardar cierra como antes', async () => {
      await guardarYCerrar(ref as any, { a: 1 }, undefined, 'x');
      expect(ref.close).toHaveBeenCalledOnceWith({ a: 1 });
    });
  });

  describe('borrar un servicio que está en un ticket', () => {
    const RUTA = 'Katzen/Banios/b1';
    const banio = { id: 'l1', descripcion: 'Baño', monto: 300, categoria: 'banio', banioId: 'b1' };
    const domicilio = {
      id: 'l2',
      descripcion: 'Domicilio',
      monto: 50,
      categoria: 'domicilio',
      domicilioDe: { tipo: 'banio', id: 'b1' },
    };
    const otra = { id: 'l3', descripcion: 'Shampoo', monto: 100, categoria: 'otro' };
    const ticket = (lineas: object[], extra: object = {}): any => ({
      activo: true,
      estado: 'abierta',
      pagado: 0,
      lineas,
      ...extra,
    });

    it('quita su línea y su domicilio, y baja el saldo', () => {
      const t = quitarServicioEnTicket(ticket([banio, domicilio, otra]), RUTA, 'x').ticket!;
      expect((t['lineas'] as any[]).map((l) => l.id)).toEqual(['l3']);
      expect(t['saldo']).toBe(100);
      expect(t['estado']).toBe('abierta');
    });

    it('si era lo único, el ticket se cancela', () => {
      const t = quitarServicioEnTicket(ticket([banio]), RUTA, 'x').ticket!;
      expect(t).toEqual(jasmine.objectContaining({ activo: false, estado: 'cancelada', saldo: 0 }));
    });

    it('con cobros no se puede; si ya se devolvió, sí', () => {
      expect(quitarServicioEnTicket(ticket([banio, otra], { pagado: 100 }), RUTA, 'x').error).toBe(
        MENSAJE_SERVICIO_COBRADO
      );
      const devuelto = ticket([{ ...banio, fueDevuelto: true }, otra], { pagado: 100 });
      expect(quitarServicioEnTicket(devuelto, RUTA, 'x').ticket).toBe(devuelto);
    });

    it('un ticket borrado o de otro servicio no estorba', () => {
      expect(lineasDeServicio(ticket([banio], { activo: false }), RUTA)).toEqual([]);
      expect(lineasDeServicio(ticket([banio]), 'Katzen/Citas/b1')).toEqual([]);
      expect(lineasDeServicio(null, RUTA)).toEqual([]);
    });
  });

  it('edad: fecha de nacimiento, texto o número', () => {
    const hoy = new Date();
    expect(edadParaMostrar(`${hoy.getDate()}/${hoy.getMonth() + 1}/${hoy.getFullYear() - 3}`)).toContain('3 años');
    expect(edadParaMostrar('6 meses')).toBe('6 meses');
    expect(edadParaMostrar('1')).toBe('1 año');
    expect(edadParaMostrar('')).toBe('');
    expect(calcularEdadPaciente('10/6/2024', new Date(2024, 5, 15))).toBe('Menos de 1 mes');
  });

  it('agenda de la mascota: cancela lo pendiente y respeta lo hecho y lo que está en un ticket', () => {
    const u = cancelarAgendaPaciente(
      {
        citas: { a: { estado: 'pendiente' }, b: { estado: 'completada' }, c: { estado: 'confirmada', visitaId: 'v' } },
        banios: { d: { estado: 'programado' }, e: { estado: 'en_proceso' } },
        estancias: { f: { estado: 'reservada' }, g: { estado: 'finalizada' } },
        recordatorios: { h: { estado: 'pendiente' }, i: { estado: 'completado' } },
      },
      { motivo: 'm', ahora: 'x', ocultar: false }
    );
    expect(Object.keys(u).filter((k) => k.endsWith('/estado'))).toEqual([
      'Katzen/Citas/a/estado',
      'Katzen/Banios/d/estado',
      'Katzen/Pension/Estancias/f/estado',
    ]);
    expect(u['Katzen/Citas/a/activo']).toBeUndefined();
    expect(u['Katzen/Recordatorios/h/activo']).toBe(false);
    expect(u['Katzen/Recordatorios/i/activo']).toBeUndefined();
  });

  describe('contra una base en memoria', () => {
    let db: RtdbMemoria;
    beforeEach(() => {
      db = new RtdbMemoria({
        Katzen: {
          Mascota: { m1: { nombre: 'Rocky', activo: true } },
          Citas: { c1: { paciente_id: 'm1', estado: 'pendiente', activo: true } },
          Banios: {
            b1: {
              paciente_id: 'm2',
              fecha_banio: '2026-12-30',
              hora_banio: '10:00',
              peluquero_id: 'p',
              estado: 'cancelado',
            },
          },
          Inventario: {
            Productos: {
              p1: { nombre: 'A', codigo_barras: '111', activo: true },
              p2: { nombre: 'B', codigo_barras: '222', activo: true },
            },
          },
        },
      });
      TestBed.configureTestingModule({
        providers: [...provideAdminTestStubs(), { provide: AngularFireDatabase, useValue: db.angularFire() }],
      });
    });

    it('borrar la mascota cancela su cita en la misma escritura', async () => {
      await TestBed.inject(PacientesService).bajaLogicaPaciente('m1');
      expect(db.leer('Katzen/Mascota/m1/activo')).toBe(false);
      expect(db.leer('Katzen/Citas/c1')).toEqual(jasmine.objectContaining({ activo: false, estado: 'cancelada' }));
    });

    it('un baño cancelado deja libre su horario', async () => {
      const nuevo: any = {
        paciente_id: 'm2',
        fecha_banio: '2026-12-30',
        hora_banio: '10:00',
        peluquero_id: 'p',
        estado: 'programado',
      };
      const servicio = TestBed.inject(BaniosService);
      await expectAsync(servicio.crearBanio(nuevo)).toBeResolved();
      await expectAsync(servicio.crearBanio(nuevo)).toBeRejected();
    });

    it('al editar un producto no deja poner el código de otro', async () => {
      const inv = TestBed.inject(InventarioService);
      await expectAsync(inv.actualizarProducto('p1', { codigo_barras: '222' })).toBeRejected();
      await expectAsync(inv.actualizarProducto('p1', { codigo_barras: '111', nombre: 'A2' })).toBeResolved();
      expect(db.leer('Katzen/Inventario/Productos/p1/nombre')).toBe('A2');
    });
  });
});
