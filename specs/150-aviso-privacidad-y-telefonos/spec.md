# Spec 150 — Aviso de privacidad, teléfono para llamar y cita sin veterinario

**Nivel:** L2. Sin cambio de datos, reglas ni Functions. Sin publicar: falta el visto bueno de Luis.

## Problema
1. El Aviso de privacidad mostraba una dirección y un teléfono de ejemplo.
2. El portal decía «llama a la clínica» con el número de WhatsApp.
3. Al mandar al ticket una cita completada sin veterinario salía «Debes asignar un veterinario a la cita», aunque sí se había agregado.
4. Los títulos de las tarjetas del aviso salían en blanco sobre blanco.

## Arreglo
- Aviso: Blvd. Acapulco 611, Arboledas del Oriente, 67117 Guadalupe, N.L. y 81 3675 2633. El correo sigue siendo el de la landing. El texto legal no cambia.
- Para llamar: 81 3675 2633 (portal y mensajes de acceso). WhatsApp: 81 3602 4090.
- Cita: `agregarServicioAVisita` ya guarda `visitaId` en la cita; se quita el segundo guardado de la cita completa en `agregarAVisita` y `agregarLineaHistorialAVisita`. Crear o editar una cita sigue pidiendo veterinario.
- Títulos del aviso: fondo `#0f766e` (verde de la marca) en `.card-header`; blanco encima da contraste 5.47.

## Criterios
- Sin datos de ejemplo en el Aviso de privacidad.
- Donde diga «llama», el número es el del local.
- Cita sin veterinario: se agrega una vez al ticket, sin error, y la cita solo cambia `visitaId` y `updated_at`.
