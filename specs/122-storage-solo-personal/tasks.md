# Tasks — Spec 122

- [x] `storage.rules` con `esPersonal()` en las 6 rutas.
- [x] Sintaxis validada con Firebase (`firebase_validate_security_rules`: sin errores), 2026-11-17.
- [x] `scripts/storage-rules-test.mjs` (personal sí; cliente, role none, sin rol y sin sesión no; límites de tamaño/tipo) + workflow de CI.
- [ ] Correr las pruebas en el emulador: no se pudo en la sesión del agente (descarga del emulador bloqueada por la red). Corren en GitHub al abrir el PR («Reglas Storage»).
- [ ] QA tras publicar: web → subir foto a un paciente de prueba y verla; app → foto de cliente de prueba; portal → entrar con cliente de prueba (sin errores).
- [ ] Publicar (Luis): `firebase deploy --only storage --project katzen-a0e3e`.
