# Spec 127 — Editar sin perder datos, inventario completo y un solo ticket

**Pidió:** Luis (22 dic 2026, «si corrige»). Origen: las 7 fallas graves de las pruebas de todos los módulos del 22 dic 2026. Nivel **L3** (tickets e inventario, datos que comparte la app móvil). Sin cambio de reglas de base de datos ni de Functions.

## Problema y causa
1. **Editar una consulta** borraba dueño y nombre de la mascota y dañaba la fecha: la fila de la lista cambiaba `fecha_registro` por texto y el formulario mandaba vacíos los campos que no carga.
2. **Editar un recordatorio** borraba dueño y mascota: mismos campos vacíos.
3. **«Llegó mercancía» y devolver un ticket** fallaban: el movimiento llevaba `orden_compra_id: undefined` y RTDB lo rechaza; la existencia ya había subido y quedaba sin movimiento.
4. **Editar un producto** no guardaba: `stock_inicial: undefined`.
5. **Editar una vacuna con próxima dosis** no se podía: el calendario no lee «2027-12-22 12:00:00» y dejaba el botón deshabilitado.
6. **Dos tickets abiertos** para el mismo cliente y día: Baños y Consultas mandan la fecha como «22/12/2026» y la búsqueda comparaba con «2026-12-22».
7. **Borrar un ticket abierto** no regresaba los productos al inventario.

## Arreglo
- `core/utils/fecha-formulario.util.ts`: `fechaParaFormulario` lee todos los formatos guardados; `mismaFechaMinuto` dice si la fecha se tocó.
- Consultas y recordatorios: al editar solo viaja lo que el formulario trae; la fecha, solo si la cambiaron. Las listas abren el registro original, no la fila con textos.
- Vacunas: fechas como `Date` local; editar una vacuna vieja no se bloquea por su recordatorio pasado; si el refuerzo ya se completó, no se crea otro.
- Inventario: `registrarMovimiento` guarda sin `undefined` y, si el movimiento falla, deshace la existencia. `regresarAlInventario` suma existencias y guarda movimientos en una sola escritura, junto con lo que mande el llamador.
- Tickets: la fecha se normaliza al buscar y al apartar el ticket del día. `devolverLineas` guarda caja, ticket e inventario en una sola escritura. `bajaLogicaVisita` cancela en transacción (solo uno gana), regresa el inventario una vez y, si algo falla, deja el ticket abierto para reintentar. Con cobros no borra.
- Kits: se regresan los componentes, nunca el SKU del paquete.
- Productos que no se descontaron al vender (sin `movimientoInventarioId`) ya no suman existencia al devolver.

## Contratos de datos (solo aditivo, opcional para la app móvil)
| Ruta | Campo | Uso |
|------|-------|-----|
| `Katzen/Visitas/{id}/lineas[]` | `salidasInventario?: {productoId, cantidad}[]` | componentes que salieron por un kit |
| `Katzen/Visitas/{id}` | `inventarioRegresadoEn?: ISO` | el ticket borrado ya regresó sus productos |

No se renombra ni se borra ningún campo. Los movimientos de regreso son `tipo: 'entrada'`, motivo «Ticket borrado» o «Devolución de venta», con `visitaId`.

## Rollback
Revertir los commits. Los campos nuevos se ignoran con el código anterior.

## Criterios
- Editar un registro completo en consultas, recordatorios, vacunas y productos solo cambia lo editado.
- Existencia y movimiento quedan los dos o ninguno.
- Baño y consulta del mismo cliente y día caen en un ticket, con las dos líneas.
- Borrar un ticket regresa cada producto una sola vez; con cobros no regresa nada.

## No incluido (anotado)
- Los datos ya dañados o los tickets borrados antes de este cambio no se corrigen.
- Si se cierra el navegador justo entre cambiar la existencia y guardar el movimiento de una entrada o salida manual, puede faltar el movimiento.
- El ticket creado desde Consultas o Vacunas dice «Sin cliente» (no mandan el nombre).
- Un servicio cuyo ticket se borró sigue marcado como enviado a cobrar.
- Doble clic en «Crear» recordatorio no duplica, pero muestra un aviso de error de más.
