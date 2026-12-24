# Spec 145 — «Llegó un paciente» 2027

Plan 2027 fase 2, etapa A2. El asistente ya existía (alta rápida); se rehace según el diseño del lienzo.

## Qué cambia
- **Dos pasos** (antes tres): 1 «¿Quién es?» y 2 «¿A qué viene?». La barra muestra un tercero, «Listo».
  - Buscar la mascota (o dueño/teléfono). Elegir una mascota pasa directo al paso 2.
  - Elegir un dueño muestra sus mascotas en el mismo paso (si tiene una sola, se elige sola) y «Nueva mascota».
  - «Es la primera vez»: registra dueño y en seguida pide su mascota.
- **Ficha** de la mascota arriba del paso 2 (nombre · dueño, especie · raza · edad, «Cambiar»).
- **Avisos antes de atender**: alergias (sin «Ninguna»/«No») y vacunas vencidas o que vencen en 30 días
  (solo la aplicación más reciente de cada vacuna; lee `proximaAplicacion`, `proxima_dosis`, `proximaFecha`).
  Si toca vacuna, la tarjeta «Vacuna» sale marcada con «Le toca vacuna».
- **Seis tarjetas por área**: Consulta, Vacuna, Baño o corte, Pensión, **Solo compra** (nuevo: abre el punto de
  venta a nombre del dueño y la mascota) y Agendar otro día. Un toque abre el formulario.
- Al cerrar el formulario: consulta y vacuna van al expediente; baño a Peluquería; pensión a Pensión;
  compra y cita se quedan donde estaban (antes todo iba al expediente).

## Datos
Solo lectura de vacunas por paciente (`VacunasService.getVacunasPorPaciente`). Si falla, el asistente sigue sin
ese aviso. No escribe nada nuevo.

## Código
- `alta-rapida/alta-rapida-ficha.util.ts` (+ spec): motivos, avisos, vacunas por vencer.
- `alta-rapida-atencion.helper.ts`: acción `compra` y `rutaDespuesDeAtender`.
