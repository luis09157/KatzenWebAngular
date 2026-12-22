# Spec 123 — Cobro, devolución e inventario «todo o nada»

**Pidió:** Luis (17 nov 2026, «sigue» al plan, etapa W-4). Origen: revisión del 16 nov 2026, puntos W3, W4 y W5. Nivel **L2/L3** (toca caja e inventario; sin cambio de modelo ni de reglas).

## Problemas
1. **Inventario descontado dos veces (W3).** Al guardar un ticket se descontaba producto por producto y después se guardaba el ticket. Si algo fallaba a la mitad (sin stock en el 3er producto, sin internet), lo ya descontado no quedaba marcado en el ticket y al reintentar se descontaba otra vez.
2. **Cobro en pasos sueltos (W4).** Primero se creaban los ingresos en caja y después se actualizaba el ticket. Si fallaba el segundo paso, el dinero quedaba en caja con el ticket «por cobrar» y se podía cobrar de nuevo. La devolución igual (inventario → caja → ticket): se podía devolver dos veces.
3. **Líneas del ticket que se pisaban (W5).** «Mandar a cobrar» (baño, cita, vacuna, pensión, consulta) leía el ticket, agregaba la línea y reescribía la lista completa; si otra persona agregaba algo al mismo tiempo, una línea se perdía. Guardar un ticket abierto en pantalla también borraba lo que otros agregaron mientras tanto.

## Arreglo
- `visitas/ticket-atomico.util.ts` (puro, con spec): arma las escrituras del cobro y de la devolución para UNA sola actualización multi-ruta de RTDB, y la función de la transacción para agregar líneas.
- `CajaService.armarMovimiento`: el mismo movimiento de siempre, con clave reservada y sin guardar. `crearMovimiento` no cambia (mismo objeto).
- `VisitasService.registrarCobro` (nuevo): caja + ticket juntos. Valida estado y saldo. Turno, servicios cobrados y saldo del cliente van después y nunca hacen fallar el cobro. `registrarPago` lo usa.
- `devolverLineas`: egreso + líneas devueltas juntos; el inventario se regresa después. Si eso falla, la devolución ya quedó (no se puede repetir) y el mensaje dice qué ajustar en Inventario.
- `agregarLinea`: transacción sobre el ticket.
- `crearVisita` / `actualizarVisita`: un fallo en pasos posteriores al guardado se marca como «ticket guardado» para no deshacer inventario.
- `pos-persistir.util.ts`: guarda la lista de salidas hechas en el intento; si el ticket no se guarda, las regresa al inventario (entrada «Reverso de venta no guardada»). Al guardar un ticket abierto conserva las líneas que otra persona agregó (`lineasCargadasIds` + `getLineasActuales`).
- `pos-orquestacion.util.ts`: con `registrarCobro` usa el cobro atómico; un fallo del folio después de cobrar ya no se reporta como cobro fallido.
- `visita-dialog`: conecta lo anterior.

## Sin cambios
Modelo de datos (mismos nodos y campos), reglas, montos, categorías, folio, corte de caja, flujo de pantalla. Compatible con la app móvil.

## Riesgo restante (aceptado)
Dos cobros del mismo ticket en el mismo segundo desde dos computadoras: ambos leen el mismo saldo. La pantalla ya bloquea el doble clic; para una clínica chica se acepta.
