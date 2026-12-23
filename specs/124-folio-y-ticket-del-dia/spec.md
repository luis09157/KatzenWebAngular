# Spec 124 — Folio de ticket sin repetir y un solo ticket abierto por día

**Pidió:** Luis (17 nov 2026, «sigue» al plan, etapa W-5). Origen: revisión del 16 nov 2026, puntos W9 y W10. Nivel **L2** (sin cambio de reglas; nodos nuevos aditivos bajo `Katzen/Caja`, que el personal ya puede escribir).

## Problemas
1. **Folio repetido (W9).** Para asignar el folio `KV-YYYYMMDD-NNN` se bajaban TODOS los tickets y se calculaba el siguiente. Dos cobros al mismo tiempo podían sacar el mismo folio, y cada cobro era más lento conforme crecía el historial.
2. **Dos tickets abiertos del mismo cliente el mismo día (W10).** «Buscar o crear el ticket del día» no estaba amarrado: dos «mandar a cobrar» al mismo tiempo (peluquería y consultorio) creaban dos tickets.

## Arreglo
- **Folio:** contador por día en `Katzen/Caja/FoliosTicket/{YYYYMMDD}` con transacción. La semilla es el folio más alto que ya existía ese día (consulta indexada por `fecha`, ya no se baja todo). El folio se pone en el ticket con otra transacción solo si aún no tiene. Utils puros: `maxFolioDelDia`, `siguienteContadorFolio`, `folioTicketDesdeNumero`.
- **Ticket del día:** antes de crear, se aparta `Katzen/Caja/TicketDelDia/{fecha}/{clienteId}` = id del ticket nuevo (transacción, `apartarTicketDelDia`). Si otro lo apartó primero, se usa su ticket. Si el apartado viejo apunta a un ticket ya cerrado o cancelado, se reemplaza. `crearVisita` acepta un id ya apartado.
- **Pruebas:** utils (spec de folio y de ticket-atomico) + `scripts/rules-test.mjs` (personal escribe los contadores; cliente del portal no).

## No incluido: empalmes de citas y baños (W12)
Para amarrarlos haría falta un candado por veterinario y día con reintentos. El caso (dos personas agendando al mismo veterinario en el mismo segundo) es muy raro con el personal actual y la validación de empalme ya existe. Se deja documentado; si llega a pasar, se retoma.

## Sin cambios
Formato del folio, folios ya asignados, reglas, pantalla.
