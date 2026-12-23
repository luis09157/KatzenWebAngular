# Tasks — Spec 132

- [x] `ticket-atomico.util` (transacción, `pendientesDeGuardar`, `TicketVisto`) + spec.
- [x] `visitas.service` (`registrarCobro`, `devolverLineas`, guardado, `terminarPendientes`, `olvidarTicketBorrado`, folio con fechas viejas).
- [x] `inventario.service.aplicarEntradaUnaVez`.
- [x] Menú de Baños, Citas, Consultas, Pensión y Vacunas: `abrirMenu` → `olvidarTicketBorrado`.
- [x] Pruebas: `dos-equipos-y-volver-a-cobrar.spec.ts`, `ticket-atomico.util.spec.ts`, `ticket-un-solo-y-borrar.spec.ts`, `visitas.service.spec.ts`.

## Registro QA — 2026-12-23
- `npm run test:ci`: **870 de 870 pasan** (Chrome headless).
- `npm run lint`: 0 errores (689 avisos, ya existían).
- `ng build --configuration production`: compila sin errores. (En la máquina de prueba falló solo el paso final de incrustar la fuente de Google por falta de red; en la Mac de Luis no aplica.)
- [ ] QA localhost con dos ventanas sobre el mismo ticket: cobrar a la vez, devolver a la vez, borrar ticket y volver a mandar el baño a cobrar.
- Sin deploy.
