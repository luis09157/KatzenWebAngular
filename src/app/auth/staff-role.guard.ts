import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router } from '@angular/router';
import { AuthProfileService, AuthAccess } from '../core/services/auth-profile.service';
import { StaffModule, mensajeAccesoDenegadoModulo, rutaInicialStaff } from '../core/config/staff-role.config';
import { LoggerService } from '../core/logger.service';
import { isRtdbUnavailableError } from '../core/utils/rtdb-read-timeout.util';
import Swal from '../core/ui/katzen-swal';

@Injectable({ providedIn: 'root' })
export class StaffRoleGuard implements CanActivate {
  constructor(
    private authProfile: AuthProfileService,
    private router: Router,
    private logger: LoggerService
  ) {}

  async canActivate(route: ActivatedRouteSnapshot): Promise<boolean> {
    const staffModule = route.data['staffModule'] as StaffModule | undefined;
    if (!staffModule) {
      return true;
    }

    let access: AuthAccess;
    try {
      access = await this.authProfile.resolveAccess();
    } catch (error) {
      if (isRtdbUnavailableError(error)) {
        this.logger.warn('StaffRoleGuard: servidor de datos no respondió');
        await this.router.navigate(['/admin/login']);
        return false;
      }
      throw error;
    }
    if (!access.staffAccess) {
      await this.router.navigate(['/admin/login']);
      return false;
    }

    if (await this.authProfile.canAccessModule(staffModule)) {
      return true;
    }

    this.logger.log(`StaffRoleGuard: acceso denegado al módulo "${staffModule}"`);
    const inicial = rutaInicialStaff(await this.authProfile.getEffectiveStaffRole());
    // Spec 158 — al entrar todos van a «Hoy»; quien no la tiene pasa directo a su pantalla, sin aviso.
    if (staffModule === 'inicio') {
      await this.router.navigate([inicial]);
      return false;
    }
    // Primero se cambia de pantalla: al entrar con un enlace directo, el aviso quedaba detrás de «Cargando…».
    void this.router.navigate([inicial]).then(() =>
      Swal.fire({
        icon: 'info',
        title: 'Esta pantalla no está en tu día a día',
        text: mensajeAccesoDenegadoModulo(staffModule),
        confirmButtonText: 'Entendido',
      })
    );
    return false;
  }
}
