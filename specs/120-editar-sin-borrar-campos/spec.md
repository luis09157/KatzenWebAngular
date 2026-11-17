# Spec 120 — Editar un cliente o una cita ya no borra datos

**Pidió:** Luis (16 nov 2026: «dale, empieza con el plan»). Origen: revisión del 16 nov 2026, puntos W1 y W2 (plan de trabajo, etapa W-1). Nivel **L2** (lógica de guardado; sin cambio de modelo ni de reglas).

## Problema
Al **editar**, `guardarCliente` y `guardarCita` hacían `set` con solo los campos del formulario: el registro se reemplazaba y todo lo que el formulario no trae se perdía.
- **Cliente:** `authUid`, `portalActivo`, `portalEmail` (la ficha dejaba de mostrar el portal y ya no se podía revocar), `saldoPendiente`, `activo`, `fecha_registro`.
- **Cita:** `avisoEnviadoEn` / `avisoDescartadoEn` (el dueño volvía a salir en «Para avisar»), `cajaMovimientoId`, `cobrada`, `visitaId` (candado contra doble cobro), `activo`.
Cambiar solo el estado de una cita no tenía el problema (manda el registro completo).

## Arreglo
- `core/utils/rtdb-editar.util.ts` → `cambiosParaEditar(payload, camposQueSeVacian)`: arma los cambios para `update` (fusiona). Reusa `omitUndefinedRtdb`.
- `clientes.service.ts` (`guardarCliente`, rama editar) y `citas.service.ts` (`guardarCita`, rama editar): `set` → `update(cambiosParaEditar(...))`.
- En citas, `domicilio` y `motivo_cancelacion` se mandan como `null` cuando el diálogo los quita, para que se sigan borrando igual que antes.
- **Sin cambios:** altas (siguen con `set`/`push`), validaciones, empalmes, modelo de datos, reglas. Compatible con la app móvil (solo deja de borrar campos).

## Pruebas
- `rtdb-editar.util.spec.ts` (5 casos): cliente conserva portal/saldo/fecha de registro; cita conserva aviso y cobro; `domicilio` y `motivo_cancelacion` se borran cuando el formulario los quita y no se pisan cuando los manda; `undefined` fuera, vacío/0/false se conservan.
- `tsc` app y spec: sin errores.

## Pendiente (no incluido)
- El diálogo de cliente vuelve a escribir `fecha` («primera visita») con la fecha de hoy en cada edición. Ya pasaba antes; no se tocó. Decidir si se corrige.
