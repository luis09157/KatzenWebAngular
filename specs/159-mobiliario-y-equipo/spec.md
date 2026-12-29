# Spec 159 — Mobiliario y equipo (activo fijo)

**Estado:** in_progress
**Nivel:** L2 (pantalla nueva y nodo aditivo `Katzen/Finanzas/Equipo`; sin cambio de reglas)

**Pedido de Luis (29-dic-2026):** «puedes hacer esa separación y poner una sección para manejar eso de mobiliario o activos
fijos en el sistema y registrarlos ahí». En Eleventa llevaban abánicos, climas y secadoras mezclados con los productos.

- Finanzas > Mobiliario y equipo: ver, buscar, agregar, editar, dar de baja y regresar.
- Total invertido = costo × piezas de lo que sigue en la clínica. No suma en inventario, ventas, gastos ni caja.
- Lo ven los perfiles que entran a Finanzas (administración y dueño). Límite: es por pantalla; las reglas de la base dejan
  leer y escribir `Finanzas` a todo el personal, como hasta ahora.
- La migración de Eleventa (`pdv:migrar`) pasa los 65 artículos «UI» una sola vez. Fecha de compra vacía: Eleventa no la trae.
- Fuera: depreciación y registrar la compra como egreso.
