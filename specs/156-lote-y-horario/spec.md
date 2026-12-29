# Spec 156 — Devolver a su lote y avisar de un horario de baño ocupado

**Estado:** in_progress
**Nivel:** L2 (inventario y tickets; solo campos nuevos, sin reglas ni cambios a datos existentes)

**Pedido de Luis (29-dic-2026):** corregir también los dos errores que quedaron fuera de la spec 155.

## Al devolver o borrar un ticket, la pieza regresa a su lote

- La salida anota en su movimiento de qué lotes tomó (`Movimientos/{id}/lotes`), en la misma escritura que los descuenta.
  Los paquetes guardan el movimiento de cada componente (`salidasInventario[].movimientoId`).
- Devolver, borrar el ticket o no poder guardar la venta suma cada pieza a esos lotes y refresca la caducidad.
- La devolución es repetible: el lote recuerda los regresos aplicados (`regresosAplicados`), como el producto (spec 132).
- Límite: lo vendido antes de este cambio no tiene lotes anotados; regresa solo a la existencia, como hasta ahora.

## Al mover un baño a un horario ocupado, avisa

- No deja si la mascota, o quien la baña, ya tiene otro baño a esa hora (la misma regla que al agregarlo).
- Si a esa hora hay baños de otras mascotas, pregunta «¿Guardar de todos modos?».
- Solo revisa si cambia el día, la hora o si se reactiva; corregir el precio o las notas no pregunta.
- Un baño agregado desde la ficha de la mascota ahora también revisa la agenda de quien baña (antes solo la de la mascota).
