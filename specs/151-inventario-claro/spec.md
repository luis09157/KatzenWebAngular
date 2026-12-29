# Spec 151 — Inventario claro para administración

**Estado:** in_progress
**Nivel:** L2 (solo pantalla; no toca datos, reglas ni funciones)

**Pedido de Luis (28-dic-2026):** la vista tiene datos que no se sabe para qué son, números que al tocarlos no hacen
nada y ocupa mucho espacio; lo útil queda hasta abajo y los avisos quizá no van ahí.

## Regla
Un número sale una sola vez, dice qué hacer y abre la lista de donde sale. Lo que no abre nada, no se pone.

## Cómo queda
- **Inicio:** acciones y búsqueda, «Por atender» (por pedir, caducan, sin precio, pedidos por recibir), dinero en
  productos y las cinco secciones. Los renglones en cero no salen. Se quitan el aviso rojo, la lista de cinco, las
  tarjetas de valor y el resumen por categoría.
- **Por atender** (antes Alertas, misma ruta): sale de los productos de hoy, con su acción (Pedir, Dar de baja, Poner
  precio). Ya no hay avisos guardados que «resolver» ni prioridades. Ahí queda «servicios guardados como producto».
- **Informes** (antes Reportes): en qué está mi dinero, qué sale más, qué no se mueve, cuánto entró y salió. El periodo
  ahora sí filtra. Se quita «rotación»: dividía las salidas de toda la historia entre 30 días.
- **Productos, Movimientos, Pedidos y Proveedores:** sin tarjetas de números al pie.
- La campanita cuenta los productos por pedir o por caducar: el mismo número que se ve al abrirla.
- «Órdenes de compra» se llama Pedidos. Su filtro usaba estados que no existen («pendiente», «parcialmente recibida») y salía vacío.
- Movimientos y Pedidos: las páginas no funcionaban hasta filtrar (salía todo junto y «0 de 0»).

## No cambia
Los avisos guardados en `Katzen/Inventario/Alertas` se siguen escribiendo, solo que ya no se leen en pantalla. El punto
de reorden no cuenta como «por pedir»: la ficha lo pone en 10 sin preguntar.
