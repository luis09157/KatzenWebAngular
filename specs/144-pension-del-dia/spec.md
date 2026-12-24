# Spec 144 — Pensión del día

Plan 2027 fase 2, etapa A1. Misma idea que Peluquería (spec 143).

## Qué cambia
- Pestañas **Hoy** / **Reservas e historial** (listado, búsqueda y resumen en la segunda).
- **Hoy**:
  - Números: hospedados, salen hoy (y cuántos sin avisar), entran hoy/mañana, por cobrar.
  - **Hospedados** (`activa` con salida después de hoy): raza y peso, tamaño, alergias de la mascota,
    notas de la estancia (alimento, medicinas), «Noche 2 de 4» con barra, fecha de salida.
  - **Entran** (`reservada` con ingreso hasta mañana; las atrasadas en ámbar): «Llegó» → `activa` sin ventana.
    **Próximas reservas** (las siguientes 5).
  - **Salen hoy** (`activa` con salida hoy o antes): primero las que falta avisar. «Avisar por WhatsApp»
    guarda `avisado_at`. «Entregar y cobrar» → `finalizada` + `fecha_salida_real` = hoy y manda al ticket con
    el monto de las **noches reales × precio por noche** (si no hay precio por noche, el total).
  - **Ya salieron, falta cobrar** (`finalizada` sin ticket ni caja) → «Cobrar».
- En celular «Salen hoy» va primero.
- Tabla de estancias legible: mascota y dueño, «22/12 → 26/12 · 4 noches», precio y precio por noche.
- Resumen en una tarjeta (antes 5 tarjetas).

## Datos (RTDB, aditivo)
`Katzen/Pension/Estancias/{id}/avisado_at` (ms), opcional. La app móvil lo ignora; no hay cambio de reglas.

## Código
- `pension/pension-dia.util.ts` (+ spec): acomoda y calcula, sin leer ni escribir la base.
- Estilos de la vista del día compartidos con Peluquería en `src/styles/_dia27.scss`
  (antes vivían en `banios.component.css` con prefijo `pel-`; ahora `dia-`, color por área con `--dia-color`).
- Se borran los estilos y getters del tablero viejo de pensión (spec 138, `lugares27`).
