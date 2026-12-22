# Tasks — Spec 125

- [x] Empalme de citas por rango de `fecha` (+ spec de `rangoBusquedaEmpalme`, 3 casos).
- [x] Duplicados de baño por `fecha_banio`.
- [x] Recordatorios por paciente al dar de baja / no agendar refuerzo.
- [x] `console.log`/`console.debug` silenciados en producción.
- [x] `tsc` app y spec sin errores (2026-11-17).
- [ ] CI del PR + `npm run build`.
- [ ] QA localhost: crear una cita que choque con otra del mismo veterinario → sigue avisando el empalme; crear baño duplicado → sigue avisando; dar de baja una vacuna con refuerzo → su recordatorio se cancela.
