import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { staffRoleIsAdminOperativo } from '../../core/config/staff-role.config';
import { AuthProfileService } from '../../core/services/auth-profile.service';

/** Spec 146 — las pantallas con costos (productos, proveedores, reportes…) son de administración. */
export const inventarioAdminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const rol = await inject(AuthProfileService).getEffectiveStaffRole();
  return staffRoleIsAdminOperativo(rol) || router.createUrlTree(['/admin/inventario']);
};
