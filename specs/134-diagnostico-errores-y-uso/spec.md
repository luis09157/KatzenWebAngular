# Spec 134 — Diagnóstico: errores y uso del panel

**Pidió:** Luis (23 dic 2026): «evitar que cuando lo usen mi sistema truene y falle; agregar analytics». Eligió: errores y fallas, qué pantallas y botones usan, números del negocio. Nivel **L3** (cambio de reglas aditivo: nodo nuevo `Katzen/Diagnostico`).

## Problema
- Cuando algo fallaba en la clínica nadie se enteraba: el error quedaba en la consola del navegador de esa computadora.
- No se sabía qué pantallas y botones se usan ni cuáles sobran en el menú.
- Google Analytics del index tiene un id de ejemplo (`G-XXXXXXXXXX`): no medía nada del panel.
- Después de publicar una versión, una pestaña abierta podía quedarse sin abrir pantallas («Loading chunk failed») sin decir por qué.

## Arreglo
- `core/diagnostico/diagnostico.util.ts` (puro): limpia mensajes (sin correos, teléfonos, tokens ni parámetros de URL), rutas sin ids, pila corta, firma para agrupar, límite por sesión (25, y el mismo error una vez cada 5 min), ruido ignorado (extensiones, ResizeObserver), resúmenes para la pantalla.
- `DiagnosticoService` (arranca en `AppComponent`): solo en `/admin` y con sesión.
  - Errores → `Katzen/Diagnostico/Errores/{día}/{id}`: tipo, mensaje, firma, pila corta, pantalla, últimos 8 pasos (pantallas y botones), quién (nombre visible del personal), navegador, versión publicada (nombre del `main-*.js`), fecha.
  - Uso → `Katzen/Diagnostico/Uso/{día}/pantallas|acciones|usuarios`: contadores que se suman en una sola escritura por minuto (o al ocultar la pestaña); si no hay red se guardan para el siguiente envío.
  - `contarAccion()` para movimientos del negocio sin inyectar nada: cobro registrado, devolución, alta de producto, productos importados.
  - Nunca lanza: si no puede escribir, sigue en silencio.
- `ErrorGlobalHandler` (reemplaza el `ErrorHandler` de Angular): registra los errores que se escapan **en silencio** (muchos son inofensivos). Solo si es «versión vieja abierta» muestra «Hay una versión nueva del sistema. Recarga para seguir» con botón Recargar.
- `ErrorMessagesService.getUserMessage` avisa a Diagnóstico: así se cuentan también los avisos de error que vio el personal («No se pudo guardar…»).
- Pantalla **Configuración → Diagnóstico del sistema** (`/admin/configuracion/diagnostico`, mismo permiso que Configuración): fallas agrupadas con lo último que hizo la persona, avisos vistos, pantallas y botones más usados, movimientos del negocio (con liga a Hoy para ventas y ganancias), pantallas del menú que nadie abrió, periodo Hoy / 7 / 30 días, borrar errores de más de 30 días.

## Reglas (aditivo)
```
Katzen/Diagnostico: .read staff
  Errores/$dia: .write staff solo para borrar el día
    $id: .write staff solo si no existe; .validate tipo, mensaje (≤500), firma, fecha
  Uso/$dia: .write staff
```
Pruebas nuevas en `scripts/rules-test.mjs` (personal sí; portal, baja, sin rol y sin sesión no).
**Deploy:** `firebase deploy --only database --project katzen-a0e3e`. Sin publicar las reglas, el panel funciona igual y Diagnóstico no guarda nada (las escrituras se rechazan en silencio).

## Privacidad
No se guardan datos de clientes ni mascotas; los textos se limpian y las rutas pierden los ids. Solo el personal puede leerlo.

## Rollback
Revertir el commit. El nodo `Katzen/Diagnostico` se puede borrar sin afectar nada.

## No incluido
- La app móvil (sigue siendo solo el panel web).
- Arreglar el id de Google Analytics del index (lo decide Luis: poner su id real o quitarlo).
