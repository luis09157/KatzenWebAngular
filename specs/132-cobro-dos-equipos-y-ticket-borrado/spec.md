# Spec 132 — Cobro con dos equipos, ticket borrado y folio con tickets viejos

**Pidió:** Luis (23 dic 2026). Origen: pendientes anotados en la spec 127 y pruebas con dos equipos sobre el mismo ticket. Nivel **L3** (caja, tickets e inventario, datos que comparte la app móvil). Sin cambio de reglas de base de datos ni de Functions.

## Problema
1. **Dos equipos cobran o devuelven el mismo ticket a la vez:** los dos escribían; quedaban dos ingresos (o dos egresos) y el producto regresaba dos veces al inventario.
2. **Se cierra el navegador justo después de cobrar:** el ticket quedaba cobrado pero el movimiento de caja o el regreso de producto podían faltar.
3. **Guardar el ticket mientras otro equipo cobra** podía pisar el cobro con la copia vieja.
4. **Ticket borrado:** el baño, consulta, cita, vacuna o pensión seguía ligado al ticket borrado y ya no se podía mandar a cobrar.
5. **Folio repetido** cuando ese día había tickets viejos guardados como «23/12/2026» (la búsqueda solo veía «2026-12-23»).

## Arreglo
- `ticket-atomico.util`: cobro, devolución y guardado se deciden con una **transacción sobre el ticket** (`TicketVisto`: si el servidor ya no coincide con lo que vio el equipo, `MENSAJE_COBRO_DE_OTRO` y no se guarda nada). Lo que falta escribir en caja e inventario queda apuntado en el mismo ticket (`pendientesDeGuardar`) con ids reservados.
- `visitas.service.terminarPendientes(visitaId)`: escribe lo apuntado; cualquier equipo lo puede llamar las veces que sea, cada movimiento solo se crea si no existe.
- `inventario.service.aplicarEntradaUnaVez`: el producto recuerda sus últimos 20 regresos (`regresosAplicados`) y no suma dos veces el mismo.
- Descuentos: cobro y devolución trabajan sobre el monto ya con descuento y conservan sus campos; `cajaMovimientoIds` en orden de pago.
- Ticket borrado: suelta los servicios ligados que no tienen cobro (se puede repetir si falla a la mitad). En Baños, Citas, Consultas, Pensión y Vacunas, al abrir el menú de una fila ligada a un ticket borrado, `olvidarTicketBorrado` deja volver a mandarla a cobrar.
- `folio-ticket-visita.util.prefijosFechaGuardada`: busca el folio del día en los formatos `aaaa-mm-dd`, `dd/mm/aaaa` y `d/m/aaaa`.

## Contratos de datos (solo aditivo, opcional para la app móvil)
| Ruta | Campo | Uso |
|------|-------|-----|
| `Katzen/Visitas/{id}` | `pendientesDeGuardar?: { caja?, entradas? }` | cobro o devolución decididos que falta escribir; se vacía solo |
| `Katzen/Inventario/Productos/{id}` | `regresosAplicados?: { [movimientoId]: true }` | últimos 20 regresos aplicados, para no duplicar |

No se renombra ni se borra ningún campo.

## Rollback
Revertir el commit. Los campos nuevos se ignoran con el código anterior; un `pendientesDeGuardar` que quede a medias no estorba al código viejo.

## Criterios
- Dos cobros a la vez del mismo ticket: un ingreso y un aviso al otro equipo.
- Dos devoluciones a la vez: un egreso y el producto regresa una vez.
- Navegador cerrado después de cobrar: otro equipo lo termina sin duplicar.
- Servicio de un ticket borrado: se puede mandar a cobrar; uno con ticket vivo, no.
- Folio sin repetir con tickets viejos `dd/mm/aaaa`.
