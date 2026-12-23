# Tasks — Spec 120

- [x] Util `cambiosParaEditar` + spec (5 casos, pasan).
- [x] `guardarCliente` (editar): `set` → `update`.
- [x] `guardarCita` (editar): `set` → `update`, con `domicilio` y `motivo_cancelacion` en `null` si el diálogo los quita.
- [x] `tsc -p tsconfig.app.json` y `tsconfig.spec.json`: sin errores.
- [ ] `npm run build` y CI (en la máquina de Luis / PR).
- [ ] QA en localhost con registros de prueba (Luis o agente con navegador):
  1. Cliente de prueba con portal y saldo → editar teléfono → sigue «Portal activo» y el saldo.
  2. Cita de prueba ya avisada → editar notas → no reaparece en «Para avisar».
  3. Cita a domicilio → quitar domicilio y guardar → ya no muestra domicilio.
  4. Cita cancelada → pasar a pendiente → sin motivo de cancelación.
  5. Alta de cliente y de cita: igual que antes.

## Registro
- 2026-11-16: código y pruebas unitarias hechos en sesión sin navegador; no se pudo recorrer la pantalla ni correr `ng build`. Sin deploy.
- Extraído: `src/app/core/utils/rtdb-editar.util.ts` (usar en cualquier otro guardado que edite con `set`).
