import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA, Type } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { Subject, of } from 'rxjs';
import Swal from 'sweetalert2';
import { provideAdminTestStubs } from '../testing/angularfire-stubs';
import { RtdbMemoria } from '../testing/rtdb-memoria';
import { CobrarAlTerminarService } from '../../visitas/cobrar-al-terminar.service';
import { HistorialDialogComponent } from '../../historiales/historial-dialog.component';
import { HistorialesComponent } from '../../historiales/historiales.component';
import { RecordatorioDialogComponent } from '../../recordatorios/recordatorio-dialog.component';
import { RecordatoriosComponent } from '../../recordatorios/recordatorios.component';
import { VacunaDialogComponent } from '../../vacunas/vacuna-dialog.component';

/** Spec 127 — editar un registro completo no debe perder ni cambiar lo que no se tocó. */
const CONSULTA = {
  id: 'h1',
  historia_clinica: 'Vómito',
  diagnostico_presuntivo: 'Gastritis',
  manejo_terapeutico: 'Dieta',
  peso: '12',
  tr: '38.5',
  hallazgos: 'Dolor',
  estudios_solicitados: 'BH',
  receta: 'Omeprazol',
  medico_atendio: 'Dra. Prueba',
  medico_atendio_uid: 'vet1',
  fecha_registro: '2026-12-20 19:45:30',
  paciente_id: 'm1',
  paciente_nombre: 'Firulais',
  cliente_id: 'c1',
  cliente: 'Ana Prueba',
  oculto_portal: false,
  cita_id: 'cita1',
  visitaId: 'v1',
  activo: true,
  created_at: '2026-12-20 19:46:00',
};
const RECORDATORIO = {
  id: 'r1',
  titulo: 'Refuerzo',
  descripcion: 'Rabia',
  tipo: 'vacuna',
  estado: 'pendiente',
  prioridad: 'alta',
  notas: 'Llamar',
  tipoDesparasitacion: 'interna',
  fecha_hora_recordatorio: '2027-12-22 12:00:00',
  fecha_recordatorio: '2027-12-22 12:00:00',
  paciente_id: 'm1',
  paciente: 'Firulais',
  cliente_id: 'c1',
  cliente: 'Ana Prueba',
  vacunaId: 'vac1',
  vacuna_relacionada_id: 'vac1',
  whatsappEnviadoEn: 1790000000000,
  activo: true,
};
const VACUNA = {
  id: 'vac1',
  vacuna: 'tipo_que_ya_no_esta',
  idVacuna: 'iv1',
  dosis: '1ml',
  lote: 'L-9',
  fechaAplicacion: '2026-12-23T01:30:00.000Z',
  fechaRecordatorio: '2027-12-22 12:00:00',
  proximaAplicacion: '2027-12-22',
  intervalo: 365,
  observaciones: 'Sin reacción',
  reaccion: 'Ninguna',
  recordatorio: true,
  aplicada: true,
  veterinario: 'Dra. Prueba',
  veterinario_id: 'vet1',
  idPaciente: 'm1',
  idCliente: 'c1',
  fechaRegistro: '2026-12-22 19:30:00',
  stability: 3,
  visitaId: 'v1',
  campoDeLaApp: 'se conserva',
  activo: true,
};

describe('Editar un registro completo (spec 127)', () => {
  let db: RtdbMemoria;

  function abrir<T>(componente: Type<T>, data: unknown, confirmacion?: unknown): T {
    TestBed.configureTestingModule({
      declarations: [componente],
      imports: [ReactiveFormsModule],
      providers: [
        ...provideAdminTestStubs(),
        { provide: AngularFireDatabase, useValue: db.angularFire() },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(confirmacion) }) } },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: CobrarAlTerminarService, useValue: {} },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideTemplate(componente, '');
    const fixture = TestBed.createComponent(componente);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  /** Lo que la pantalla de lista le pasa al diálogo cuando se edita una fila. */
  function dataDesdeLista(accion: (dialog: any, destroy$: Subject<void>) => void): any {
    const open = jasmine.createSpy('open').and.returnValue({ afterClosed: () => of(false) });
    accion({ open }, new Subject<void>());
    return open.calls.mostRecent().args[1].data;
  }

  const sinSello = (r: any) => {
    const { updated_at: _omit, ...resto } = r;
    return resto;
  };

  beforeEach(() => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    db = new RtdbMemoria({
      Katzen: {
        Mascota: { m1: { nombre: 'Firulais', especie: 'Perro', idCliente: 'c1' } },
        Historiales_Clinicos: { h1: CONSULTA },
        Historiales_Notas_Internas: { h1: { texto: 'Nota' } },
        Recordatorios: { r1: RECORDATORIO },
        Vacunas: { vac1: VACUNA },
      },
    });
  });

  /** La pantalla de Consultas con la base de prueba ya cargada. */
  const lista = () =>
    Object.assign(Object.create(HistorialesComponent.prototype), {
      historialesService: { getHistorialesActivos: () => of([CONSULTA]) },
      pacientesMap: { m1: 'Firulais' },
      calcularKpisMes: () => undefined,
      aplicarVistaListado: () => undefined,
      destroy$: new Subject<void>(),
      recargar$: new Subject<void>(),
    });
  const filaDeLista = (pantalla: any) => {
    pantalla.cargarHistoriales();
    return pantalla.todasFilas[0];
  };
  const desdeLista = () =>
    dataDesdeLista((dialog) => {
      const pantalla = Object.assign(lista(), { dialog });
      pantalla.editarHistorial(filaDeLista(pantalla));
    });

  it('consulta: la tabla muestra la fecha guardada, no «N/P»', () => {
    const pantalla = lista();
    expect(pantalla.formatearFecha(filaDeLista(pantalla).fecha_registro)).toContain('20/12/2026');
  });

  for (const [origen, data] of [
    ['la lista', desdeLista],
    ['el expediente', () => ({ historial: { ...CONSULTA, fecha_formateada: '20/12/2026' }, modoVer: false })],
  ] as const) {
    it(`consulta desde ${origen}: conserva fecha, dueño y mascota`, async () => {
      const c = abrir(HistorialDialogComponent, data());
      await Promise.resolve();
      expect(c.historialForm.value.fecha_registro.getDate()).toBe(20);
      expect(c.historialForm.value.hora).toBe(19);
      c.historialForm.patchValue({ notas_internas: 'Nota', diagnostico_presuntivo: 'Gastritis leve' });
      await c.guardarHistorial();
      expect(sinSello(db.leer('Katzen/Historiales_Clinicos/h1'))).toEqual({
        ...CONSULTA,
        diagnostico_presuntivo: 'Gastritis leve',
      });
    });
  }

  it('consulta: si cambian la hora, sí se guarda la fecha nueva', async () => {
    const c = abrir(HistorialDialogComponent, desdeLista());
    c.historialForm.patchValue({ notas_internas: 'Nota', hora: 8, minuto: 5 });
    await c.guardarHistorial();
    expect(db.leer('Katzen/Historiales_Clinicos/h1/fecha_registro')).toBe('2026-12-20 08:05:00');
  });

  const filaRecordatorio = { ...RECORDATORIO, paciente: 'N/P', fecha_recordatorio: '22/12/2027' };
  for (const [origen, data] of [
    [
      'la lista',
      () =>
        dataDesdeLista((dialog, destroy$) =>
          RecordatoriosComponent.prototype.abrirModalRecordatorio.call(
            { recordatoriosCrudos: [RECORDATORIO], dialog, destroy$ } as any,
            filaRecordatorio
          )
        ),
    ],
    ['el expediente', () => ({ ...RECORDATORIO, fecha_formateada: '22/12/2027' })],
  ] as const) {
    it(`recordatorio desde ${origen}: conserva fecha, dueño y mascota`, async () => {
      const c = abrir(RecordatorioDialogComponent, data());
      c.recordatorioForm.patchValue({ notas: 'Llamar en la tarde' });
      await c.guardarRecordatorio();
      expect(sinSello(db.leer('Katzen/Recordatorios/r1'))).toEqual({ ...RECORDATORIO, notas: 'Llamar en la tarde' });
    });
  }

  it('recordatorio: si cambian la hora, sí se guarda la fecha nueva', async () => {
    const c = abrir(RecordatorioDialogComponent, { ...RECORDATORIO });
    c.recordatorioForm.patchValue({ hora_material: '09:30' });
    await c.guardarRecordatorio();
    expect(new Date(db.leer('Katzen/Recordatorios/r1/fecha_hora_recordatorio'))).toEqual(new Date(2027, 11, 22, 9, 30));
  });

  const confirmar = {
    agendar: true,
    fecha: new Date(2027, 11, 22, 12, 0),
    intervaloDias: 365,
    esquemaCodigo: 'x',
    etapaEsquema: 'refuerzo',
    hintsMostrados: [],
  };

  it('vacuna con próxima dosis: abre con fechas legibles, guarda sin perder campos ni duplicar el refuerzo', async () => {
    const c = abrir(VacunaDialogComponent, { ...VACUNA }, confirmar);
    expect(c.vacunaForm.value.fechaRecordatorio).toEqual(new Date(2027, 11, 22, 12, 0));
    expect(c.vacunaForm.value.proximaAplicacion).toEqual(new Date(2027, 11, 22));
    c.vacunaForm.patchValue({ lote: 'L-10' });
    await c.guardarVacuna();
    expect(db.leer('Katzen/Vacunas/vac1')).toEqual(jasmine.objectContaining({ ...VACUNA, lote: 'L-10' }));
    expect(Object.keys(db.leer('Katzen/Recordatorios'))).toEqual(['r1']);
  });

  it('vacuna cuyo refuerzo ya se completó: editarla no crea otro', async () => {
    db.datos['Katzen'].Recordatorios.r1.estado = 'completado';
    const c = abrir(VacunaDialogComponent, { ...VACUNA }, confirmar);
    c.vacunaForm.patchValue({ lote: 'L-10' });
    await c.guardarVacuna();
    expect(db.leer('Katzen/Vacunas/vac1/lote')).toBe('L-10');
    expect(Object.keys(db.leer('Katzen/Recordatorios'))).toEqual(['r1']);
  });
});
