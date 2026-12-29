/** Labels de toolbar admin por segmento de ruta (spec 049). */
export const ADMIN_ROUTE_LABELS: Record<string, string> = {
  inicio: 'Hoy',
  paciente: 'Pacientes',
  'pacientes-admin': 'Pacientes',
  clientes: 'Clientes',
  'contactos-web': 'Contactos web',
  citas: 'Citas',
  historiales: 'Consultas',
  vacunas: 'Vacunas',
  recordatorios: 'Recordatorios',
  banios: 'Peluquería',
  inventario: 'Inventario',
  recibir: 'Llegó mercancía',
  conteo: 'Contar',
  productos: 'Productos',
  movimientos: 'Movimientos',
  proveedores: 'Proveedores',
  ordenes: 'Pedidos',
  alertas: 'Por atender',
  reportes: 'Informes',
  finanzas: 'Finanzas y corte',
  domicilios: 'Domicilios',
  equipo: 'Mobiliario y equipo',
  'servicios-clinica': 'Catálogo de servicios',
  visitas: 'Cobrar',
  pension: 'Pensión',
  consentimientos: 'Consentimientos',
  usuarios: 'Personal y portal',
  configuracion: 'Configuración',
};

/** Resuelve label para URL admin (ej. `/admin/inventario/productos` → Productos). */
export function resolveAdminRouteLabel(url: string): string {
  const path = url.split('?')[0].replace(/\/+$/, '');
  if (!path.startsWith('/admin')) {
    return 'Admin';
  }
  const segments = path
    .replace(/^\/admin\/?/, '')
    .split('/')
    .filter(Boolean);
  if (!segments.length) {
    return ADMIN_ROUTE_LABELS['inicio'];
  }
  for (let i = segments.length - 1; i >= 0; i--) {
    const label = ADMIN_ROUTE_LABELS[segments[i]];
    if (label) {
      return label;
    }
  }
  return 'Admin';
}
