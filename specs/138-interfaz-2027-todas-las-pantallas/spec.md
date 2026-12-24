# Spec 138 — Interfaz 2027 en todas las pantallas

**Pedido de Luis (24 dic 2026):** «va haz todas» — pasar al sistema real el diseño aprobado en el lienzo
«Katzen 2027 · muestra de interfaz» (23 pantallas), pantalla por pantalla, con commit al terminar cada parte.

## Reglas
- Solo presentación: plantillas y estilos. No se cambian servicios, rutas de datos ni reglas de RTDB.
- Cada pantalla conserva todos sus botones y acciones actuales; se reacomodan, no se quitan.
- Estilos con alcance (`.admin-shell` / componente), tokens `--k27-*` de `katzen-2027.scss`.
- Cada parte: pruebas completas (`ng test`), revisión en computadora (1366) y celular (390), commit en `main`.

## Partes
1. Expediente del paciente: ficha arriba (foto, nombre, expediente, raza, edad, peso, dueño), alergia en rojo
   siempre visible, «Nueva consulta» como botón principal, conteos en las pestañas, historia a la derecha.
2. Cobrar (punto de venta).
3. Llegó un paciente, Agenda, Peluquería, Pensión.
4. Inventario, Pacientes, Para avisar, Cierre del día, Reportes, Configuración.
5. Entrar, Portal de dueños, Consentimiento, Página de inicio (marca Katzen: vino #8E2F5E y verde agua).
