import { Component, OnInit } from '@angular/core';
import { staffRoleIsAdminOperativo } from '../../core/config/staff-role.config';
import { LoggerService } from '../../core/logger.service';
import { AuthProfileService } from '../../core/services/auth-profile.service';

/** Spec 146 — administración ve el panel con costos; las veterinarias, la lista del día a día sin costos. */
@Component({
  selector: 'app-inventario-inicio',
  template: `
    <app-dashboard-inventario *ngIf="esAdmin === true"></app-dashboard-inventario>
    <app-almacen-dia *ngIf="esAdmin === false"></app-almacen-dia>
  `,
})
export class InventarioInicioComponent implements OnInit {
  /** `null` mientras se lee el rol: así nunca se asoma el panel con costos. */
  esAdmin: boolean | null = null;

  constructor(
    private authProfile: AuthProfileService,
    private logger: LoggerService
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      this.esAdmin = staffRoleIsAdminOperativo(await this.authProfile.getEffectiveStaffRole());
    } catch (error) {
      this.logger.error('Inventario: no se pudo leer el rol', error);
      this.esAdmin = false;
    }
  }
}
