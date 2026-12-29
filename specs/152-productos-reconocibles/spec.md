# Spec 152 — Productos que se reconocen de un vistazo

**Estado:** in_progress
**Nivel:** L2 (solo pantalla; no toca datos, reglas ni funciones)

**Pedido de Luis (28-dic-2026):** los productos no se ven bien; la categoría casi no se ve ni se distingue.

## Cómo queda
- Cada categoría tiene ícono, color y nombre (`categoria-aspecto.util.ts`, `app-producto-icono`); con foto, va la foto. Es el
  mismo en Productos, en la lista de las veterinarias y en Por atender.
- **Tarjeta:** ícono, nombre, categoría de su color, precio y existencia. Toda la tarjeta abre la ficha; QR, historial,
  pedir y borrar quedan en «⋮». Sin «—» cuando falta un dato.
- **Lista:** de once columnas a siete, con código, presentación y marca debajo del nombre.
- La existencia usa las palabras de las demás pantallas: «Hay 13», «Queda 1, pedir», «Se acabó».
- Filtros alineados, con «Todos», y las categorías aparte de lo que hay que atender.
