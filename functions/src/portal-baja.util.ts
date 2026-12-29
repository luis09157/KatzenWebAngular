/** Spec 006 — qué hacer con la cuenta del portal cuando se borra (baja lógica) a su cliente. */
export interface PerfilPortal {
  role?: string;
  roles?: string[];
  clienteId?: string;
  activo?: boolean;
}

export type BajaPortal =
  | { tipo: 'nada' }
  /** Cuenta solo del dueño: se da de baja el perfil y se deshabilita la entrada. */
  | { tipo: 'cerrar'; cambios: Record<string, unknown> }
  /** También es del personal: conserva su entrada y pierde solo la parte de cliente. */
  | { tipo: 'quitar-cliente'; cambios: Record<string, unknown> };

export function bajaPortalAlBorrarCliente(perfil: PerfilPortal | null, clienteId: string): BajaPortal {
  // Sin perfil no hay permisos que quitar. Si la cuenta ya es de otro cliente, no es de quien se borró.
  if (!perfil || !clienteId || perfil.clienteId !== clienteId) return { tipo: 'nada' };

  const roles = [perfil.role, ...(Array.isArray(perfil.roles) ? perfil.roles : [])].map((r) =>
    String(r || '').toLowerCase()
  );
  if (roles.includes('staff') || roles.includes('dual')) {
    return { tipo: 'quitar-cliente', cambios: { role: 'staff', roles: ['staff'], clienteId: null } };
  }
  return { tipo: 'cerrar', cambios: { activo: false } };
}
