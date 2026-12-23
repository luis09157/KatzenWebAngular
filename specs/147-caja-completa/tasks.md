# Tasks — Spec 147

- [x] Descuentos: `descuento.util`, `descuento-dialog`, ticket en pantalla, impreso, PDF y WhatsApp.
- [x] Efectivo: `efectivo-dialog`, `CajaService.registrarEfectivo` / `borrarEfectivo`.
- [x] Corte: totales por método, terminal y banco, `corte-impreso.util`, `cortes-anteriores-dialog`, anular.
- [x] Regla de `Katzen/Caja/Efectivo` y sus pruebas en `scripts/rules-test.mjs`.
- [x] QA 2026-12-23 (emuladores, datos ficticios) a 1366 y 390, como administración y recepción: descuento al ticket y a un renglón, quitarlo, devolver con descuento, meter, sacar y borrar efectivo, sacar de más, corte con un cobro entrando desde otro equipo, corte con faltante, complementario, imprimir y anular.
- [ ] e2e de Cypress (sin binario en el contenedor donde se programó).
- [ ] Revisión de Luis en pantalla y confirmar permisos.
- [ ] Publicar reglas (pide ok de Luis).
- [x] 2026-12-26: pasada a main 607dc19 (Interfaz 2027). El descuento va en el paso de cobro y «Sacar efectivo» es una tarjeta de Cobrar. Recorrido repetido en emuladores: descuento, devolución, retiro, corte con un cobro entrando y anular.
