# Spec 143 — Peluquería por peluquera

## Problema
El tablero de peluquería (spec 138) y el listado repetían las mismas mascotas. Las tarjetas no decían quién
bañaba a quién, el carácter de la mascota, sus alergias ni cuánto faltaba, y «Cobrar» aparecía antes de entregar.

## Qué cambia
- Pestañas **Hoy** / **Agenda e historial**. El listado, la búsqueda, el CSV y los números del período viven en
  la segunda pestaña: ya no se repiten en «Hoy».
- **Hoy** se organiza por peluquera (`peluquero_id` o `peluquero`):
  - **En la mesa** (`estado = en_proceso`): tamaño, raza y peso, carácter (`comportamiento`), alergias
    (`alergias_conocidas`), avance «35 de 60 min» (`tiempo_inicio` + `duracion_estimada`, 60 si falta) y hora
    aproximada en que termina.
  - **Sigue** (`programado`): los que ya llegaron (`llegada_at`) primero, luego por hora. Botón «Llegó» o «Empezar».
  - Cada peluquera muestra cuántos servicios tiene y a qué hora se desocupa (aproximado).
- **Para entregar** (`completado` sin ticket ni pago): primero los que falta avisar. «Avisar por WhatsApp» abre
  el mensaje al celular del dueño y guarda `avisado_at`. «Entregar y cobrar» usa el flujo de siempre
  (`terminarYCobrar` → ticket del día).
- **Falta acomodar**: baños de hoy sin peluquera; «Asignar» abre el baño para editarlo.
- «Listo, avisar al dueño» = pide precio si falta → `completado` (entra a Cobrar → por cobrar hoy) → WhatsApp.

## Datos (RTDB, aditivo)
`Katzen/Banios/{id}`:
- `llegada_at` (ms) — nuevo, opcional.
- `avisado_at` (ms) — nuevo, opcional.
- `tiempo_inicio` / `tiempo_fin` — ya existían en el modelo; ahora se llenan al iniciar/terminar. Al
  «regresar a programado» se borra `tiempo_inicio` (null).
La app móvil ignora los campos nuevos. Las reglas no validan campos de Banios: no hay cambio de reglas.

## Código
- `banios/banio-mesas.util.ts` (+ spec): agrupa y calcula, sin leer ni escribir la base.
- Se borra `banio-tablero.util.ts` (spec 138), ya sin uso.
- `banios.service.ts`: `marcarLlegada`, `marcarAvisado`, tiempos en `cambiarEstadoBanio`.
