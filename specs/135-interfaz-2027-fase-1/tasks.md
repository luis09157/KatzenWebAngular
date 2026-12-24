# Tasks — Spec 135

- [x] `src/styles/katzen-2027.scss` + `angular.json` + Inter en `index.html`.
- [x] Banner y panel sin franja de color.
- [x] Hoy: encabezado, tarjetas, filas (`hoy-encabezado.util.ts` + spec, 3 casos).
- [x] Pie de diálogos que se acomoda en celular.

## Registro QA — 2026-12-23
- `npm run test:ci`: **965 de 965 pasan**. `tsc` y `eslint` (dashboard) sin errores. `check:mobile`: 0 errores nuevos.
- Navegador (Chromium 1366 px y 390 px) con citas y baños de ejemplo en base en memoria: encabezado, tarjetas y filas como en la muestra aprobada; en celular «Llegó un paciente» arriba a lo ancho y acciones a lo ancho.
- [ ] QA de Luis en localhost: recorrer varias pantallas (el estilo general cambia todas) y avisar lo que se vea raro.
- Sin deploy.
