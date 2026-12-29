import { Injectable } from '@angular/core';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { CurrentStaffService } from '../../core/services/current-staff.service';
import { SucursalContextService } from '../../core/services/sucursal-context.service';
import { EquipoClinica, EquipoFormData, normalizarEquipo, ordenarEquipo } from './equipo.util';

/** `Katzen/Finanzas/Equipo` — spec 159. */
@Injectable({ providedIn: 'root' })
export class EquipoService {
  private readonly path = 'Katzen/Finanzas/Equipo';

  constructor(
    private db: AngularFireDatabase,
    private currentStaff: CurrentStaffService,
    private sucursal: SucursalContextService
  ) {}

  getEquipo(): Observable<EquipoClinica[]> {
    return this.db
      .list<EquipoClinica>(this.path)
      .snapshotChanges()
      .pipe(map((filas) => ordenarEquipo(filas.map((f) => normalizarEquipo(f.payload.val(), f.payload.key)))));
  }

  async crear(data: EquipoFormData): Promise<void> {
    const staffId = await this.currentStaff.getStaffId();
    const id = this.db.createPushId();
    const ahora = new Date().toISOString();
    await this.db.object(`${this.path}/${id}`).set(
      this.sucursal.stamp({
        ...normalizarEquipo(data, id),
        created_at: ahora,
        updated_at: ahora,
        created_by: staffId || 'system',
      })
    );
  }

  async actualizar(id: string, data: EquipoFormData): Promise<void> {
    const { nombre, tipo, piezas, costo, fechaCompra, estado, notas } = normalizarEquipo(data);
    await this.guardar(id, { nombre, tipo, piezas, costo, fechaCompra, estado, notas });
  }

  /** Baja lógica: se puede regresar. */
  async cambiarActivo(id: string, activo: boolean): Promise<void> {
    await this.guardar(id, { activo });
  }

  private async guardar(id: string, cambios: Partial<EquipoClinica>): Promise<void> {
    await this.db.object(`${this.path}/${id}`).update({ ...cambios, updated_at: new Date().toISOString() });
  }
}
