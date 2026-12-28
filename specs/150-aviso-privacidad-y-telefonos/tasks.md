# Tasks — Spec 150

- [x] `landing/privacidad/privacidad.component.html`: dirección y teléfono.
- [x] `core/utils/login-error-copy.util`, `portal/utils/portal-clinica-contacto.util`, `environments`: teléfono del local.
- [x] `citas.component` (`agregarAVisita`, `agregarLineaHistorialAVisita`): sin segundo guardado. Prueba en `citas.component.spec.ts`.
- [x] `privacidad.component.css`: fondo de los títulos de las tarjetas.

## Registro QA — 2026-12-28 (emuladores, datos ficticios)
- `test:ci` 1045 de 1045 · lint 0 errores · build correcto · `check:mobile` sin errores nuevos.
- La prueba de la cita falla con el código anterior y pasa con el nuevo.
- Pantalla a 1366 y 375: Aviso de privacidad y citas del portal. A 375: portal sin mascotas.
- Cita sin veterinario (1366 y 375) y con veterinario (1366), desde el menú de la fila: «Agregada a visita», una línea por cita.
- Títulos de las 6 tarjetas del aviso legibles a 1366 y 375.
- Sin deploy.
