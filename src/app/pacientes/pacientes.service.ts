import { Injectable } from '@angular/core';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { Observable, map } from 'rxjs';
import { Paciente } from '../core/models';
import { AgendaPaciente, cancelarAgendaPaciente } from './pendientes-paciente.util';
import { LoggerService } from '../core/logger.service';
import { SucursalContextService } from '../core/services/sucursal-context.service';
import { RtdbPagedListService, RtdbPageResult } from '../core/services/rtdb-paged-list.service';
import { rtdbFechaAhora } from '../core/utils/rtdb-date.util';
import { calcularPacienteEstadisticas, PacienteEstadisticas } from '../core/utils/entity-stats.util';
import { hydratePaciente } from '../core/utils/paciente-hydrate.util';
import { resolverExpedienteParaPersistir } from '../core/utils/folio-expediente-paciente.util';
import { FolioExpedienteService } from '../core/services/folio-expediente.service';

@Injectable({
  providedIn: 'root',
})
export class PacientesService {
  private readonly pageSizeDefault = 100;

  constructor(
    private db: AngularFireDatabase,
    private logger: LoggerService,
    private sucursalContext: SucursalContextService,
    private pagedList: RtdbPagedListService,
    private folios: FolioExpedienteService
  ) {}

  getPacientesPage(
    pageSize = this.pageSizeDefault,
    endBeforeKey?: string | null
  ): Observable<RtdbPageResult<Paciente>> {
    return this.pagedList
      .fetchPage<Paciente>('Katzen/Mascota', pageSize, endBeforeKey, (p) => p.activo !== false)
      .pipe(
        map((page) => ({
          ...page,
          items: page.items
            .map((p) => hydratePaciente(p.id, p) as Paciente & { id: string })
            .sort((a, b) => {
              const fechaA = new Date(a.fecha_creacion || a.fecha_registro || (a as any).created_at || 0);
              const fechaB = new Date(b.fecha_creacion || b.fecha_registro || (b as any).created_at || 0);
              return fechaB.getTime() - fechaA.getTime();
            }),
        }))
      );
  }

  getPacientes(): Observable<Paciente[]> {
    return this.db
      .list('Katzen/Mascota')
      .snapshotChanges()
      .pipe(
        map((actions) =>
          actions
            .map((a) => hydratePaciente(a.key, a.payload.val()))
            .filter((paciente: Paciente) => paciente.activo !== false)
            .sort((a, b) => {
              const fechaA = new Date(a.fecha_creacion || a.fecha_registro || (a as any).created_at || 0);
              const fechaB = new Date(b.fecha_creacion || b.fecha_registro || (b as any).created_at || 0);
              return fechaB.getTime() - fechaA.getTime();
            })
        )
      );
  }

  /** Totales reales en RTDB (toda la colección activa), independiente de la paginación de la tabla. */
  getEstadisticas(sucursalId: string): Observable<PacienteEstadisticas> {
    return this.getPacientes().pipe(map((pacientes) => calcularPacienteEstadisticas(pacientes, sucursalId)));
  }

  getPaciente(id: string): Observable<Paciente | null> {
    return this.db
      .object(`Katzen/Mascota/${id}`)
      .valueChanges()
      .pipe(map((val) => (val != null && typeof val === 'object' ? hydratePaciente(id, val) : null)));
  }

  guardarPaciente(paciente: Paciente & { id: string }) {
    paciente = this.sucursalContext.stamp(paciente as Record<string, unknown>) as Paciente & { id: string };
    if (paciente.activo === undefined) {
      paciente.activo = true;
    }
    paciente.expediente = resolverExpedienteParaPersistir(paciente.expediente, paciente.id);
    return this.db.object(`Katzen/Mascota/${paciente.id}`).set(paciente);
  }

  crearPaciente(paciente: Paciente): Promise<string> {
    const original = paciente;
    paciente = this.sucursalContext.stamp(paciente as Record<string, unknown>) as Paciente;
    paciente.activo = true;
    paciente.fecha_creacion = new Date().toISOString();
    return this.folios.reservarSiguiente().then((folio) => {
      paciente.expediente = folio;
      original.expediente = folio;
      return this.db
        .list('Katzen/Mascota')
        .push(paciente)
        .then(async (ref) => {
          if (!ref.key) {
            throw new Error('No se pudo crear el paciente');
          }
          const id = ref.key;
          await this.db.object(`Katzen/Mascota/${id}`).update({ id, expediente: folio });
          const unico = await this.folios.asegurarUnico(id, folio, async (nuevo) => {
            await this.db.object(`Katzen/Mascota/${id}`).update({ expediente: nuevo });
          });
          paciente.expediente = unico;
          original.expediente = unico;
          return id;
        });
    });
  }

  /** @deprecated Usar bajaLogicaPaciente — preserva datos en RTDB */
  eliminarPaciente(id: string): Promise<void> {
    return this.bajaLogicaPaciente(id).then(() => undefined);
  }

  actualizarPaciente(id: string, cambios: Partial<Paciente>) {
    const next: Partial<Paciente> = { ...cambios };
    if ('expediente' in next) {
      next.expediente = resolverExpedienteParaPersistir(next.expediente, id);
    }
    const estado = String((next as { estado?: string }).estado || '').trim();
    const marcarFallecido = estado.toLowerCase() === 'fallecido';
    return this.db
      .object(`Katzen/Mascota/${id}`)
      .update(next)
      .then(async () => {
        if (marcarFallecido) {
          await this.archivarRecordatoriosPorPaciente(id);
          const pendientes = cancelarAgendaPaciente(await this.agendaDePaciente(id), {
            motivo: 'La mascota falleció',
            ahora: new Date().toISOString(),
            ocultar: false,
          });
          if (Object.keys(pendientes).length) await this.db.database.ref().update(pendientes);
        }
      });
  }

  /** Spec 017: al marcar Fallecido, archivar recordatorios (baja lógica, no remove). */
  async archivarRecordatoriosPorPaciente(pacienteId: string): Promise<number> {
    if (!pacienteId) return 0;
    const snap = await this.db.database
      .ref('Katzen/Recordatorios')
      .orderByChild('paciente_id')
      .equalTo(pacienteId)
      .once('value');
    const val = snap.val() as Record<string, { activo?: boolean }> | null;
    if (!val) return 0;
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updates: Record<string, unknown> = {};
    let count = 0;
    for (const [rid, rec] of Object.entries(val)) {
      if (rec?.activo === false) continue;
      updates[`Katzen/Recordatorios/${rid}/activo`] = false;
      updates[`Katzen/Recordatorios/${rid}/updated_at`] = timestamp;
      updates[`Katzen/Recordatorios/${rid}/archivadoPorFallecido`] = true;
      count++;
    }
    if (count > 0) {
      await this.db.database.ref().update(updates);
    }
    return count;
  }

  // Baja lógica: marcar como inactivo (update parcial — no borra datos)
  // Spec 155: también cancela lo que tenía agendado (antes su cita seguía en la lista como «N/P»).
  async bajaLogicaPaciente(id: string): Promise<void> {
    const pendientes = cancelarAgendaPaciente(await this.agendaDePaciente(id), {
      motivo: 'Mascota borrada',
      ahora: new Date().toISOString(),
      ocultar: true,
    });
    await this.db.database.ref().update({
      ...pendientes,
      [`Katzen/Mascota/${id}/activo`]: false,
      [`Katzen/Mascota/${id}/fechaBaja`]: rtdbFechaAhora(),
    });
  }

  private async agendaDePaciente(id: string): Promise<AgendaPaciente> {
    const leer = async (ruta: string) =>
      (await this.db.database.ref(ruta).orderByChild('paciente_id').equalTo(id).once('value')).val();
    const [citas, banios, estancias, recordatorios] = await Promise.all(
      ['Katzen/Citas', 'Katzen/Banios', 'Katzen/Pension/Estancias', 'Katzen/Recordatorios'].map(leer)
    );
    return { citas, banios, estancias, recordatorios };
  }

  reactivarPaciente(id: string) {
    return this.db.object(`Katzen/Mascota/${id}`).update({
      activo: true,
      fechaBaja: '',
    });
  }

  agregarLogActividad(pacienteId: string, actividad: Record<string, unknown>): Promise<void> {
    if (!pacienteId) {
      this.logger.error('Error: pacienteId está vacío');
      return Promise.reject('pacienteId está vacío');
    }

    const logRef = this.db.list(`Katzen/Log_Paciente/${pacienteId}`);
    const logEntry = {
      ...actividad,
      fecha_creacion: new Date().toISOString(),
      timestamp: Date.now(),
    };

    this.logger.log('Log entry a guardar:', logEntry);
    this.logger.log('Ruta en Firebase:', `Katzen/Log_Paciente/${pacienteId}`);

    return logRef
      .push(logEntry)
      .then((ref) => {
        this.logger.log('Log de actividad guardado exitosamente con ID:', ref.key);
        return Promise.resolve();
      })
      .catch((error) => {
        this.logger.error('Error al guardar log de actividad:', error);
        return Promise.reject(error);
      });
  }

  getLogActividades(pacienteId: string): Observable<any[]> {
    this.logger.log('Obteniendo log de actividades para paciente:', pacienteId);
    return this.db
      .list(`Katzen/Log_Paciente/${pacienteId}`)
      .snapshotChanges()
      .pipe(
        map((changes) => {
          const log = changes
            .map((c) => ({ id: c.payload.key, ...(c.payload.val() as any) }))
            .sort((a, b) => b.timestamp - a.timestamp); // Más reciente primero
          this.logger.log('Log obtenido de Firebase:', log);
          return log;
        })
      );
  }

  // Métodos para registrar diferentes tipos de actividades
  registrarHistorialClinico(pacienteId: string, historial: any): Promise<void> {
    this.logger.log('Registrando historial clínico en log:', { pacienteId, historial });

    const actividad = {
      tipo: 'historial_clinico',
      titulo: 'Historial Clínico',
      descripcion: historial.diagnostico_presuntivo || historial.diagnostico || 'Sin diagnóstico',
      icono: 'medical_services',
      color: '#7b2c5c',
      datos: {
        diagnostico: historial.diagnostico_presuntivo || historial.diagnostico || 'Sin diagnóstico',
        tratamiento: historial.manejo_terapeutico || historial.tratamiento || 'Sin tratamiento',
        medicamentos: historial.receta || historial.medicamentos || 'Sin medicamentos',
      },
    };

    return this.agregarLogActividad(pacienteId, actividad);
  }

  registrarVacuna(pacienteId: string, vacuna: any): Promise<void> {
    // Asegurar que fecha_aplicacion tenga un valor válido
    let fechaAplicacion = vacuna.fecha_aplicacion;
    if (!fechaAplicacion) {
      fechaAplicacion = new Date().toISOString();
      console.warn('PacientesService - fecha_aplicacion undefined, usando fecha actual:', fechaAplicacion);
    }

    return this.agregarLogActividad(pacienteId, {
      tipo: 'vacuna',
      titulo: 'Vacuna Aplicada',
      descripcion: `${vacuna.nombre_vacuna} - ${vacuna.dosis}`,
      icono: 'vaccines',
      color: '#4caf50',
      datos: {
        nombre_vacuna: vacuna.nombre_vacuna,
        dosis: vacuna.dosis,
        fecha_aplicacion: fechaAplicacion,
      },
    });
  }

  registrarRecordatorio(pacienteId: string, recordatorio: any): Promise<void> {
    this.logger.log('Registrando recordatorio en log:', { pacienteId, recordatorio });

    const actividad = {
      tipo: 'recordatorio',
      titulo: 'Recordatorio',
      descripcion: recordatorio.titulo || 'Sin título',
      icono: 'notifications',
      color: '#ff9800',
      datos: {
        titulo: recordatorio.titulo || 'Sin título',
        fecha_recordatorio: recordatorio.fecha_hora_recordatorio || recordatorio.fecha_recordatorio,
        prioridad: recordatorio.prioridad || 'media',
      },
    };

    return this.agregarLogActividad(pacienteId, actividad);
  }

  registrarCita(pacienteId: string, cita: any): Promise<void> {
    return this.agregarLogActividad(pacienteId, {
      tipo: 'cita',
      titulo: 'Cita Programada',
      descripcion: cita.motivo,
      icono: 'event',
      color: '#2196f3',
      datos: {
        motivo: cita.motivo,
        fecha_hora: cita.fecha_hora,
        estado: cita.estado,
      },
    });
  }

  // Métodos para registrar ediciones
  registrarEdicionHistorialClinico(pacienteId: string, historial: any): Promise<void> {
    return this.agregarLogActividad(pacienteId, {
      tipo: 'historial_clinico_editado',
      titulo: 'Historial Clínico Editado',
      descripcion: historial.diagnostico_presuntivo || historial.diagnostico || 'Sin diagnóstico',
      icono: 'edit',
      color: '#ff9800',
      datos: {
        diagnostico: historial.diagnostico_presuntivo || historial.diagnostico || 'Sin diagnóstico',
        tratamiento: historial.manejo_terapeutico || historial.tratamiento || 'Sin tratamiento',
        medicamentos: historial.receta || historial.medicamentos || 'Sin medicamentos',
      },
    });
  }

  registrarEdicionVacuna(pacienteId: string, vacuna: any): Promise<void> {
    // Asegurar que fecha_aplicacion tenga un valor válido
    let fechaAplicacion = vacuna.fecha_aplicacion;
    if (!fechaAplicacion) {
      fechaAplicacion = new Date().toISOString();
      console.warn('PacientesService - fecha_aplicacion undefined en edición, usando fecha actual:', fechaAplicacion);
    }

    return this.agregarLogActividad(pacienteId, {
      tipo: 'vacuna_editada',
      titulo: 'Vacuna Editada',
      descripcion: `${vacuna.nombre_vacuna} - ${vacuna.dosis}`,
      icono: 'edit',
      color: '#ff9800',
      datos: {
        nombre_vacuna: vacuna.nombre_vacuna,
        dosis: vacuna.dosis,
        fecha_aplicacion: fechaAplicacion,
      },
    });
  }

  registrarEdicionRecordatorio(pacienteId: string, recordatorio: any): Promise<void> {
    return this.agregarLogActividad(pacienteId, {
      tipo: 'recordatorio_editado',
      titulo: 'Recordatorio Editado',
      descripcion: recordatorio.titulo,
      icono: 'edit',
      color: '#ff9800',
      datos: {
        titulo: recordatorio.titulo,
        fecha_recordatorio: recordatorio.fecha_hora_recordatorio,
        prioridad: recordatorio.prioridad,
      },
    });
  }

  // Métodos para registrar eliminaciones
  registrarEliminacionHistorialClinico(pacienteId: string, historial: any): Promise<void> {
    return this.agregarLogActividad(pacienteId, {
      tipo: 'historial_clinico_eliminado',
      titulo: 'Historial Clínico Eliminado',
      descripcion: historial.diagnostico_presuntivo || historial.diagnostico || 'Sin diagnóstico',
      icono: 'delete',
      color: '#f44336',
      datos: {
        diagnostico: historial.diagnostico_presuntivo || historial.diagnostico || 'Sin diagnóstico',
        tratamiento: historial.manejo_terapeutico || historial.tratamiento || 'Sin tratamiento',
        medicamentos: historial.receta || historial.medicamentos || 'Sin medicamentos',
      },
    });
  }

  registrarEliminacionVacuna(pacienteId: string, vacuna: any): Promise<void> {
    // Usar los campos correctos según la estructura de la base de datos
    const nombreVacuna = vacuna.vacuna || 'Vacuna sin nombre';
    const dosis = vacuna.dosis || 'Sin dosis';

    // Asegurar que fecha_aplicacion tenga un valor válido
    let fechaAplicacion = vacuna.fechaAplicacion || vacuna.fechaRegistro;
    if (!fechaAplicacion) {
      fechaAplicacion = new Date().toISOString();
      console.warn(
        'PacientesService - fechaAplicacion undefined en eliminación, usando fecha actual:',
        fechaAplicacion
      );
    }

    return this.agregarLogActividad(pacienteId, {
      tipo: 'vacuna_eliminada',
      titulo: 'Vacuna Eliminada',
      descripcion: `${nombreVacuna} - ${dosis}`,
      icono: 'delete',
      color: '#f44336',
      datos: {
        nombre_vacuna: nombreVacuna,
        dosis: dosis,
        fecha_aplicacion: fechaAplicacion,
      },
    });
  }

  registrarEliminacionRecordatorio(pacienteId: string, recordatorio: any): Promise<void> {
    return this.agregarLogActividad(pacienteId, {
      tipo: 'recordatorio_eliminado',
      titulo: 'Recordatorio Eliminado',
      descripcion: recordatorio.titulo,
      icono: 'delete',
      color: '#f44336',
      datos: {
        titulo: recordatorio.titulo,
        fecha_recordatorio: recordatorio.fecha_hora_recordatorio,
        prioridad: recordatorio.prioridad,
      },
    });
  }

  // Método de prueba para verificar la conexión a Firebase
  probarLogActividad(pacienteId: string): Promise<void> {
    this.logger.log('Probando log de actividad para paciente:', pacienteId);

    const actividadPrueba = {
      tipo: 'prueba',
      titulo: 'Prueba de Log',
      descripcion: 'Esta es una prueba del sistema de log',
      icono: 'info',
      color: '#2196f3',
      datos: {
        mensaje: 'Prueba exitosa',
        timestamp: new Date().toISOString(),
      },
    };

    return this.agregarLogActividad(pacienteId, actividadPrueba);
  }
}
