# Tasks — Spec 123

- [x] `ticket-atomico.util.ts` + spec (13 casos).
- [x] `CajaService.armarMovimiento` (crearMovimiento igual).
- [x] `VisitasService`: `registrarCobro`, `devolverLineas` atómica, `agregarLinea` con transacción, errores «ticket guardado».
- [x] `pos-persistir`: reverso de inventario + conservar líneas de otros (6 casos nuevos).
- [x] `pos-orquestacion`: cobro atómico + folio no tumba el cobro (3 casos nuevos).
- [x] `tsc` app y spec sin errores; 63 casos de Jasmine pasan (nuevos + existentes de visitas/pos), 2026-11-17, fuera de Karma.
- [ ] `npm test` completo y `npm run build` (CI del PR).
- [ ] QA en localhost con datos de prueba (L3: no en producción):
  1. Ticket con 2 productos, cobro mixto (efectivo + tarjeta) → caja, ticket y existencias cuadran.
  2. Cobro parcial y luego el resto → folio único, estado cerrado.
  3. Devolver una línea de producto → egreso en caja, línea devuelta, stock regresa.
  4. Ticket abierto en pantalla; desde Peluquería «terminar y mandar a cobrar» un baño del mismo cliente; guardar el ticket → el baño sigue.
  5. Sin internet (DevTools offline) al guardar un ticket con productos → error; al volver, existencias sin descontar de más.

## Registro
- 2026-11-17: hecho en sesión sin navegador ni emulador. Sin deploy.
