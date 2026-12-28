import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import Swal from 'sweetalert2';

import { CitasComponent } from './citas.component';
import {
  ADMIN_TEST_DECLARATIONS,
  ADMIN_TEST_IMPORTS,
  provideAdminTestStubs
} from '../core/testing/angularfire-stubs';

describe('CitasComponent', () => {
  let component: CitasComponent;
  let fixture: ComponentFixture<CitasComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [CitasComponent, ...ADMIN_TEST_DECLARATIONS],
      imports: [...ADMIN_TEST_IMPORTS],
      providers: [...provideAdminTestStubs()],
      schemas: [NO_ERRORS_SCHEMA]
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(CitasComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('muestra la fecha de la cita sin correrla un día (spec 138)', () => {
    expect(component.getFechaParte({ fecha: '2026-12-24' })).toBe('24/12/2026');
    expect(component.getFechaParte({ fecha_hora: '2026-12-24T09:00' })).toBe('24/12/2026');
  });

  it('una cita completada sin veterinario se agrega al ticket sin avisar error (spec 149)', async () => {
    const c = component as any;
    const guardar = spyOn(c.citasService, 'guardarCita').and.rejectWith(
      new Error('Debes asignar un veterinario a la cita.')
    );
    const agregar = jasmine.createSpy('agregarServicioAVisita').and.resolveTo({ visitaId: 'v1', lineaId: 'l1' });
    c.visitasService = { agregarServicioAVisita: agregar, getVisita: async () => ({ id: 'v1' }) };
    spyOn(c.dialog, 'open');
    spyOn(c, 'cargarCitas');
    const aviso = spyOn(Swal, 'fire').and.resolveTo({} as any);
    await component.agregarAVisita({ id: 'cita1', cliente_id: 'c1', paciente_id: 'p1', precio: 300, estado: 'completada' });
    expect(agregar).toHaveBeenCalledOnceWith(jasmine.objectContaining({ citaId: 'cita1', monto: 300 }));
    expect(guardar).not.toHaveBeenCalled();
    expect((aviso.calls.mostRecent().args[0] as any).icon).toBe('success');
  });
});
