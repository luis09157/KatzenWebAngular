# Spec 139 — Inventario listo para medicamentos + avisos claros

**Pedido de Luis (24 dic 2026):** que las doctoras puedan dar de alta su inventario fácil (con foto, con ml),
que funcione como en los sistemas de la competencia, que el usuario sepa si fue error suyo, del sistema o un aviso,
que guardar no se atore, con todas las pruebas.

## Arreglos
- «Llegó mercancía» pedía lote, caducidad, proveedor y factura y **los tiraba**. Ahora se guardan en el movimiento
  y en un lote (`Katzen/Inventario/Lotes/{productoId}/{loteId}`, aditivo). El producto guarda la caducidad y el
  lote más próximos (`fecha_caducidad`, `lote_actual`, campos que ya existían) → las alertas de caducidad funcionan.
- `ErrorMessagesService` tronaba si `error.code` no era texto.

## Nuevo
- Presentación: `unidad_compra` + `contenido_por_unidad` (frasco de 100 ml). Existencias y salidas en la unidad
  de uso (`unidad_medida`). En «Llegó mercancía» se captura en frascos o en ml.
- Fracciones: ml, g, kg, litro, tableta y dosis aceptan decimales (2.5 ml, ½ tableta); se redondea a 3 decimales.
- Salidas FEFO: se descuenta primero del lote que caduca antes (sin detener la salida si falla).
- Ficha de medicamento opcional: principio activo, concentración, vía, especies; caducidad y lote al dar de alta.
- Unidades nuevas: ampolleta, pieza, bolsa, sobre.
- Foto: «Tomar foto» (cámara trasera) y «Galería»; se reduce a 1280 px JPEG antes de subir (adiós error de 5 MB).
- Avisos (`core/avisos`): listo / aviso / revisa (dato) / sin conexión / falla del sistema, cada uno con su color e
  icono, sin ventanas que bloqueen. Las fallas se anotan en Diagnóstico y ofrecen «Reintentar». Aplicado a inventario.

## Rendimiento
- El alta ya no baja todo el catálogo para revisar el código repetido: consulta por índice `codigo_barras`.
- Revisar alertas después de un movimiento ya no detiene el guardado.

## Compatibilidad
Todo aditivo: campos opcionales nuevos y nodo `Lotes`. La app del celular sigue leyendo `stock_actual`.
Reglas RTDB sin cambios (Inventario ya permite escritura a staff).

## Spec 140 (continuación, 24 dic 2026)
- Recibir orden de compra: pide lote y caducidad por producto; primero entran las existencias y al final se marca
  la orden (antes podía quedar «recibida» sin existencias si algo fallaba). Las alertas ya no detienen la recepción.
- Expediente: botón «Medicamentos usados» en cada consulta → descuenta del inventario (acepta 2.5 ml), ligado al
  paciente y la consulta, avisando de sus alergias.
- CRUD probado (`inventario-crud.spec.ts`, base en memoria que rechaza `undefined` como Firebase): productos,
  proveedores, órdenes y movimientos. Errores encontrados y arreglados: proveedor/orden con campos vacíos no se
  guardaban, editar proveedor con campo vacío fallaba, la búsqueda tronaba con códigos numéricos viejos.
