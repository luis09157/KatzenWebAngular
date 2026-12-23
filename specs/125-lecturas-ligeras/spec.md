# Spec 125 — Guardar sin bajar toda la historia y consola limpia en producción

**Pidió:** Luis (17 nov 2026, «sigue con W6»). Origen: revisión del 16 nov 2026, punto W11 + datos de clientes en la consola. Nivel **L2** (sin cambio de reglas: todos los índices usados ya existen).

## Problema
Varias acciones bajaban la colección completa solo para validar algo, y se iban haciendo más lentas conforme crece la historia:
- **Guardar una cita:** bajaba TODAS las citas para revisar empalmes del veterinario.
- **Guardar un baño:** bajaba TODOS los baños para revisar duplicados y el horario del peluquero.
- **Dar de baja una vacuna** (o no agendar refuerzo / paciente fallecido): bajaba TODOS los recordatorios.
- **Cobrar:** bajaba todos los tickets para el folio (ya resuelto en la spec 124).
Además, 172 `console.log` imprimían en el navegador datos de clientes, mascotas y vacunas.

## Arreglo
- `citas.service`: `citasCercanas()` consulta por índice `fecha` solo ±36 h alrededor de la cita (`rangoBusquedaEmpalme` en `cita-agenda.util`, con spec). Si la cita no se puede ubicar en el tiempo, revisa todas como antes.
- `banios.service`: `baniosDelDia()` consulta por índice `fecha_banio` (las reglas comparaban la misma fecha exacta, así que el resultado es el mismo).
- `recordatorios.service.cancelarPendientesPorVacuna(vacunaId, pacienteId?)`: con paciente, solo sus recordatorios (índices `paciente_id` e `idPaciente`); sin paciente, todos como antes. `vacunas.service` le pasa el paciente.
- `main.ts`: en producción `console.log` y `console.debug` no imprimen. `console.error` y `console.warn` siguen.

## Sin cambios
Reglas de validación (mismos mensajes y criterios), reglas de base de datos, pantallas.

## Pendiente (no incluido)
Las pantallas de lista (Citas, Baños, Vacunas, Recordatorios, Historiales, Caja, Tickets) siguen bajando todo para mostrar y filtrar. Cambiarlas a «por rango de fechas» o paginadas cambia cómo se usan (filtros, búsqueda); va en una spec de UI aparte cuando se sienta lento.
