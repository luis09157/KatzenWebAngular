# Tasks — Spec 134

- [x] `core/diagnostico/diagnostico.util.ts` + spec (15 casos).
- [x] `DiagnosticoService`, `contarAccion`, `ErrorGlobalHandler` + spec (9 casos con base en memoria: guarda limpio, bucle una vez, sin sesión/fuera del panel nada, base caída no truena, contadores, reintento, avisos mostrados, versión nueva, manejador nunca lanza).
- [x] Enganche en `ErrorMessagesService`, `AppModule`, `AppComponent`; acciones en `visitas.service` e `inventario.service`.
- [x] Pantalla Configuración → Diagnóstico + spec (5 casos).
- [x] Reglas `Katzen/Diagnostico` + casos en `rules-test.mjs`.

## Registro QA — 2026-12-23
- `npm run test:ci`: **962 de 962 pasan**. `tsc` sin errores. `eslint` de lo tocado: 0 errores.
- Navegador (Chromium 1366 px y 390 px) con datos de ejemplo: KPIs, fallas agrupadas con pasos, avisos, barras de pantallas, botones, negocio, pantallas sin uso; en celular todo en una columna.
- [ ] CI del PR (pruebas de reglas con emulador).
- [ ] Publicar reglas de base de datos (Luis).
- [ ] QA de Luis: usar el panel un rato y abrir Configuración → Diagnóstico.
- Sin deploy.
