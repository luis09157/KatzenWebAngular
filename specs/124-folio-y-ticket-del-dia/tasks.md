# Tasks — Spec 124

- [x] Folio con contador transaccional + semilla del día (consulta indexada).
- [x] Apartado del ticket del día + `crearVisita(data, idFijo)`.
- [x] Utils + specs; `tsc` app/spec sin errores; specs de visitas pasan (2026-11-17, fuera de Karma).
- [x] `rules-test.mjs`: personal escribe `Caja/FoliosTicket` y `Caja/TicketDelDia`; cliente no.
- [ ] CI del PR (incluye «Reglas RTDB»).
- [ ] QA localhost: cobrar dos tickets seguidos el mismo día → folios 001 y 002; mandar a cobrar un baño y una consulta del mismo cliente → un solo ticket abierto.
