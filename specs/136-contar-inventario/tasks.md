# Tasks — Spec 136

- [x] `conteo.util.ts` + spec (9 casos).
- [x] `ConteoComponent` + spec (8 casos: escanear y guardar, sumar anaqueles, sin cantidad, alta de código nuevo, buscar por nombre, terminar ajusta solo lo que cambió, sin supervisor no ajusta y conserva, recupera borrador).
- [x] Ruta y botones.

## Registro QA — 2026-12-23
- `npm run test:ci`: **982 de 982 pasan**. `tsc` y `eslint` sin errores.
- Navegador (Chromium 1366 px y 390 px) con base en memoria: escanear 3 códigos con Enter, buscar «vacuna», código inexistente con «Dar de alta»; lista con Cuadra/Faltan/Sobran; borrador guardado. En celular sin desbordes.
- [ ] QA de Luis con un lector de código real.
- Sin deploy.
