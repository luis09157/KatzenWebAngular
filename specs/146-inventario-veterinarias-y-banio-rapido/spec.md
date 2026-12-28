# Spec 146 — Inventario para veterinarias, recibir varios y baño rápido

**Estado:** implementado, sin publicar · **Pidió:** Luis (2026-12-23: «lo primero que harán es el almacén, o sea
inventario, y agregar baños»; las veterinarias registran entradas y ajustan existencias, sin ver costos ni cambiar precios).

Se suma a lo publicado el 24 dic (specs 138–145); no reemplaza el panel de administración ni «Peluquería por peluquera».

## Qué cambia
- **Rol doctor** entra a Inventario. Ve la lista del día (`almacen-dia`): buscar o escanear, «Usé uno», sacar varios,
  cambiar caducidad, por pedir (WhatsApp) y caduca pronto. Administración sigue viendo su panel (`inventario-inicio` elige por rol).
- Productos, movimientos, proveedores, órdenes, alertas y reportes muestran costos: solo administración
  (`inventario-admin.guard`). «Contar» manda los códigos nuevos a «Llegó mercancía» si no es administración.
- **Llegó mercancía** (`/admin/inventario/recibir`): varios productos, caducidad, lote y factura en una sola escritura, con
  «Deshacer». Lo que se compra en frascos se cuenta en frascos y se guarda en ml (spec 139).
- **Producto nuevo sin precio** (`falta_precio`): no se ofrece en Cobrar hasta que administración le ponga precio.
- **Baño rápido** en Peluquería › Hoy: mascota, «Lo mismo que la última vez», quién lo baña y guardar.
- La búsqueda de productos ya no distingue acentos ni orden de palabras.

- **Panel de administración:** aviso «N productos sin precio» con botón; «Llegó mercancía» abre la pantalla de varios productos
  (la ventana de uno solo sigue en Movimientos). Los números de «por acabarse» y «caducan pronto» cuentan productos, no avisos.
- **Corregir cuántos hay** de un solo producto, sin hacer un conteo. «Contar» dice la unidad cuando va en ml o tabletas.

## Datos (aditivo)
`Productos/{id}.falta_precio` (opcional). Lotes y movimientos usan la forma de la spec 139. Sin cambios de reglas.

## Límites conocidos
- El costo se oculta en pantalla; las reglas de la base todavía dejan leerlo a todo el personal.
- Regresar un producto («Deshacer» de «Usé uno», devoluciones) suma existencias, pero no regresa la pieza a su lote.
- La cámara para escanear depende del navegador: funciona en Android con Chrome, no en iPhone.
