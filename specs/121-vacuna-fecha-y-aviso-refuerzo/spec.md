# Spec 121 — Vacuna «aplicada» con fecha correcta y aviso si falla el recordatorio

**Pidió:** Luis (16 nov 2026). Origen: revisión del 16 nov 2026, puntos W7 y W8 (plan de trabajo, etapa W-2). Nivel **L2**.

## 1. «Aplicada» después de las 6 pm quedaba con fecha de mañana
Causa: `marcarAplicada` guardaba `fechaAplicacion` con la hora UTC (`toISOString`). En Monterrey (UTC−6) cualquier hora desde las 18:00 ya es el día siguiente.
Arreglo: `fechaAplicacion: formatRtdbLocal(new Date())` (mismo formato `YYYY-MM-DD HH:mm:ss`, en hora local). `fechaActualizacion` no cambia.

## 2. El recordatorio de refuerzo podía fallar sin aviso
Causa: `sincronizarRecordatorioRefuerzo` devuelve `undefined` si algo falla y el diálogo solo tenía mensajes para creado / actualizado / no agendado.
Arreglo: en `vacuna-dialog` (`textoExitoGuardado` y `mostrarExitoGuardado`), si no hay resultado se agrega: «No se pudo crear el recordatorio de refuerzo. Créalo a mano en Recordatorios.» La vacuna se guarda igual.

## Sin cambios
Modelo de datos, reglas, flujo de cobro, esquemas. Vacunas ya guardadas con fecha corrida no se corrigen solas.

## No incluido (decidir aparte)
Caducidad de inventario calculada en UTC (`inventario.service.ts`): cambia cuándo salen las alertas; se deja para una spec propia.
