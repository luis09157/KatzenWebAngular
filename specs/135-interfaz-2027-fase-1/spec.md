# Spec 135 — Interfaz Katzen 2027, fase 1 (estilo general + Hoy)

**Pidió:** Luis (23 dic 2026): «que se note un software de 2026 o 2027… nuevo, ágil, fácil de entender, que se vea bien siempre». Aprobó la muestra «claro y limpio» (Hoy, Cobrar y Hoy en celular) y dijo «dale implementa este cambio». Nivel **L2** (solo pantallas y estilos; no toca datos ni reglas).

## Qué cambia
### Estilo general del panel (`src/styles/katzen-2027.scss`, al final de `styles` en `angular.json`)
- Solo dentro de `.admin-shell` y de los diálogos del panel: la página pública y el portal de dueños NO cambian.
- Letra **Inter** (se agrega a la liga de Google Fonts de `index.html`; Poppins se queda para la página pública y el portal).
- Fondo gris muy claro, tarjetas blancas con línea fina, títulos en tinta oscura (antes azul marino), botones con esquinas suaves (12 px, no píldora) y 44 px para tocar.
- Menú lateral blanco con el elemento activo en verde suave.
- Tablas con encabezado discreto y fila resaltada al pasar el mouse.
- Encabezados de página (`app-admin-page-banner`) y paneles (`app-admin-data-panel`) sin la franja de color de 5 px arriba.
- En celular, los botones del pie de los diálogos ya se acomodan en varias líneas (antes `nowrap !important` los apretaba); el principal va arriba a lo ancho.

### Hoy
- Encabezado: fecha larga, saludo y una línea con lo pendiente («Hay 6 pendientes para hoy y 3 por cobrar.»). Dos botones: «Llegó un paciente» (principal) y «Venta mostrador».
- Cuatro tarjetas que llevan a su pantalla: Citas de hoy, Peluquería (cuántos en proceso), Por cobrar ($ y cuántos), En pensión (o Pacientes si no hay nadie hospedado).
- «Hoy en la clínica»: cada fila con hora, cuadrito con la inicial (verde cita, azul peluquería, naranja pensión), mascota y dueño, y su acción. En celular la acción va a lo ancho.
- Se quitaron del encabezado los botones «Punto de venta», «Pacientes» y «Citas hoy»: siguen en el menú y en las tarjetas.

## No incluido (siguientes fases)
- Cobrar (punto de venta) con el diseño nuevo — fase 2.
- Resto de pantallas una por una (Pacientes, Citas, Peluquería, Inventario, Finanzas…) — reciben ya el estilo general, falta el ajuste fino.
- Modo oscuro.

## Rollback
Quitar `katzen-2027.scss` de `angular.json` y revertir el commit.
