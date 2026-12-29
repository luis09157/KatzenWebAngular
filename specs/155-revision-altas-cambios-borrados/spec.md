# Spec 155 — Revisión de altas, cambios y borrados

**Estado:** in_progress
**Nivel:** L2 (cambia pantallas y una regla de la base: `Config/inversionMeta`)

**Pedido de Luis (29-dic-2026):** una revisión más exhaustiva para encontrar errores y problemas de uso al agregar,
editar y borrar, y corregirlos.

## Lo que se encontró y cómo queda

### Se perdía lo escrito
- Cita empalmada, correo repetido o cualquier falla al guardar cita, cliente, mascota o usuario: la ventana ya se había
  cerrado. Ahora se guarda primero y se cierra después (`guardarYCerrar`).
- Al editar un cliente se avisa del correo repetido o mal escrito con la ventana abierta.

### Borrados que dejaban cosas colgando
- Baño, cita, consulta, vacuna o estancia en un ticket abierto: el cargo seguía cobrándose. Ahora la pregunta lo dice y
  se quita del ticket; si era lo único, el ticket se cancela. Si ya tiene cobros, no se borra y se explica usar Devolver.
- Mascota borrada: sus citas, baños, pensión y recordatorios pendientes se cancelan en la misma escritura. Fallecida:
  además de los recordatorios, se cancelan. Lo que está en un ticket no se toca.
- «¿Borrar este historial?» salía otra vez después de confirmar.
- Finanzas: un movimiento de un ticket ya no se borra suelto (dejaba el ticket pagado sin dinero en caja).

### Cambios que no se guardaban
- Observaciones de un baño, salida prevista de una estancia, personal de un consentimiento: no se podían vaciar.
- Quitar la próxima fecha de una vacuna dejaba vivo el recordatorio.
- Proveedor nuevo: se ignoraban calificación y productos que suministra.
- Producto con mínimo o punto de reorden en 0: al editar cambiaba solo a 5 y 10.
- Editar un cliente cambiaba su fecha a la de hoy.
- Meta de inversión: la dueña (`super_admin`) veía el botón y la base la rechazaba (`database.rules.json`).

### Datos mal mostrados
- Edad con la fecha de nacimiento tal cual («05/03/2022 años») o con día y mes volteados.
- Pedidos nuevos o con entrega parcial salían como «borrador» y «parcial».
- Portal: Pensión, Recordatorios, Visitas y Consentimientos llevaban el título «Tus mascotas».

### Validaciones
- Baño cancelado ya no aparta su horario. Salida de pensión antes del ingreso, consulta con solo espacios y código de
  barras de otro producto ya no se aceptan.
- Correo del cliente: se bloquea solo si ya es su acceso al portal; un error de dedo se puede corregir.

### Listas en vivo
- Cada guardado abría otra escucha de la misma lista. Queda una sola por lista.
- Expediente: al cambiar de mascota se deja de escuchar la anterior (podía pintarse en la ficha nueva).
- Recibir un pedido: los renglones se duplicaban si el inventario cambiaba con la ventana abierta.

### Error del login en la consola
`refreshFirebaseMessagingSw` se llamaba sin atrapar el rechazo: sin red o con un bloqueador, registrar
`firebase-messaging-sw.js` falla y salía como error de la página. Ya se atrapa. No se reprodujo en producción.

## Fuera de alcance
- Devolver un ticket no regresa la pieza a su lote.
- Un baño editado a un horario ocupado no se avisa.

## Despliegue
Hosting y reglas de base de datos (`firebase deploy --only database`). Sin migraciones.
