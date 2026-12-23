# Spec 147 — Caja completa: descuentos, efectivo y corte

**Estado:** in_progress
**Pidió:** Luis (23 dic 2026). Nivel **L3** (dinero, permisos y un nodo nuevo).

## Qué cambia
1. **Descuento:** botón en el paso de cobro. A todo el ticket o a un renglón, en % o en pesos, siempre con motivo. Se ve el precio normal tachado, el descuento y el total. Sale también en el ticket impreso, en el PDF y en WhatsApp. No se puede si el ticket ya tiene un pago ni si quedaría en $0. Avisa si algo queda por debajo de su costo.
2. **Sacar efectivo** (en Cobrar): pagar un gasto, retirar dinero o meter cambio. Avisa si se saca más de lo que hay. Lo de hoy se lista y se puede borrar mientras no haya entrado en un corte.
3. **Corte de caja:** efectivo, tarjeta, transferencia, tickets, descuentos, devoluciones y gastos. Además del efectivo se puede comparar con la terminal y el banco (opcional). Se actualiza solo si entra un cobro mientras se cuenta. Se imprime en 80 mm.
4. **Cortes anteriores:** en el corte y en Finanzas. Detalle, volver a imprimir y anular (solo el último y el mismo día).

## Permisos (supuesto, falta que Luis lo confirme)
Descuentos, efectivo, cortes anteriores y anular: administración y dueños. El corte lo sigue haciendo cualquiera que cobra. Se decide en `staffRoleAutorizaCaja()` y en la regla de `Katzen/Caja/Efectivo`.
El límite de descuentos y de anular cortes está en la pantalla; en la base, el personal ya podía escribir tickets y cortes. En `Efectivo`, la regla impide que otro rol cree o cambie registros.

## Datos (todo aditivo)
- `Visitas/{id}/lineas[]`: `descuento`, `descuentoPct`, `descuentoMotivo`, `descuentoPorUid`, `descuentoPorNombre`. **`monto` ya viene rebajado**: totales, caja y devoluciones no cambian.
- `Caja/Efectivo/{id}` (nuevo): `tipo` retiro|entrada, `monto`, `motivo`, `fecha`, `activo`, autor. No es ingreso ni gasto. Un gasto pagado con la caja es un egreso normal en `Movimientos`.
- `Caja/Cortes/{id}`: totales por método, `tickets`, `descuentos`, `devoluciones`, `gastos`, `contado*`, `diferencia*`, `createdByNombre`, `anuladoEn`, `anuladoPor`. `cuadrado` sigue siendo solo del efectivo.

## Para publicar
Hay que publicar también `database.rules.json`. Sin esa regla funciona, pero la base no impide que otro rol registre retiros.

## Fuera de alcance
Autorizar un descuento con la clave de otra persona, topes de descuento por rol y descuentos automáticos por cliente.
