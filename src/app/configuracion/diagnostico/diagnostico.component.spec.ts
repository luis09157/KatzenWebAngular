import { TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import Swal from 'sweetalert2';
import { RtdbMemoria } from '../../core/testing/rtdb-memoria';
import { diaLocal } from '../../core/diagnostico/diagnostico.util';
import { DiagnosticoComponent } from './diagnostico.component';
import { DiagnosticoLecturaService } from './diagnostico-lectura.service';

describe('DiagnosticoComponent (spec 134)', () => {
  const hoy = diaLocal();
  const ayer = DiagnosticoLecturaService.ultimosDias(2)[1];
  const viejo = DiagnosticoLecturaService.ultimosDias(40)[39];
  let db: RtdbMemoria;

  const err = (firma: string, tipo = 'no_controlado', usuario = 'Ana') => ({
    tipo,
    mensaje: `Falla ${firma}`,
    firma,
    pantalla: '/admin/visitas',
    pasos: ['→ /admin/visitas', '• Cobrar'],
    usuario,
    navegador: 'Chrome 131 · Windows',
    version: 'main-abc',
    fecha: `${hoy}T10:00:00.000Z`,
  });

  beforeEach(() => {
    db = new RtdbMemoria({
      Katzen: {
        Diagnostico: {
          Errores: {
            [hoy]: { a1: err('a'), a2: err('a', 'no_controlado', 'Luis'), m1: err('m', 'mostrado') },
            [ayer]: { b1: err('b') },
            [viejo]: { v1: err('v') },
          },
          Uso: {
            [hoy]: { pantallas: { admin_visitas: 7, admin_inicio: 3 }, acciones: { 'admin_visitas~Cobrar': 4, 'negocio~Cobro_registrado': 2 }, usuarios: { Ana: 5, Luis: 1 } },
          },
        },
      },
    });
    TestBed.configureTestingModule({
      declarations: [DiagnosticoComponent],
      providers: [{ provide: AngularFireDatabase, useValue: db.angularFire() }],
      schemas: [NO_ERRORS_SCHEMA],
    });
  });

  async function crear() {
    const f = TestBed.createComponent(DiagnosticoComponent);
    f.detectChanges();
    await f.componentInstance.cargar();
    f.detectChanges();
    return f;
  }

  it('resume fallas, avisos, uso y lo que nadie abre', async () => {
    const f = await crear();
    const c = f.componentInstance;
    expect(c.fallas.map((g) => [g.firma, g.veces, g.usuarios])).toEqual([
      ['a', 2, 2],
      ['b', 1, 1],
    ]);
    expect(c.avisos.length).toBe(1);
    expect(c.totalFallas).toBe(3);
    expect(c.personas).toBe(2);
    expect(c.visitas).toBe(10);
    expect(c.pantallas[0].nombre).toBe('Cobrar / tickets');
    expect(c.botones[0]).toEqual(jasmine.objectContaining({ boton: 'Cobrar', total: 4 }));
    expect(c.negocio).toEqual([{ nombre: 'Cobro registrado', total: 2 }]);
    expect(c.sinUso).toContain('Inventario · productos');
    expect(c.sinUso).not.toContain('Hoy');
    const txt = (f.nativeElement as HTMLElement).textContent || '';
    expect(txt).toContain('Falla a');
    expect(txt).toContain('Fallas del sistema');
  });

  it('el periodo «Hoy» deja fuera lo de ayer', async () => {
    const f = await crear();
    await f.componentInstance.cambiarPeriodo(1);
    expect(f.componentInstance.fallas.map((g) => g.firma)).toEqual(['a']);
  });

  it('abrir un error muestra lo último que hizo la persona', async () => {
    const f = await crear();
    f.componentInstance.alternar('a');
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Lo último que hizo');
  });

  it('borrar errores de más de 30 días no toca los recientes', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    const f = await crear();
    await f.componentInstance.borrarViejos();
    const dias = Object.keys(db.leer('Katzen/Diagnostico/Errores'));
    expect(dias.sort()).toEqual([ayer, hoy].sort());
  });

  it('sin permiso para leer muestra un mensaje claro', async () => {
    const svc = TestBed.inject(DiagnosticoLecturaService);
    spyOn(svc, 'leer').and.rejectWith(new Error('permission_denied'));
    const f = TestBed.createComponent(DiagnosticoComponent);
    await f.componentInstance.cargar();
    expect(f.componentInstance.error).toContain('reglas');
  });
});
