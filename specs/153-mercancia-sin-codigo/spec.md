# Spec 153 — Recibir mercancía sin código

**Estado:** in_progress
**Nivel:** L2 (solo pantalla; se guarda con la misma entrada de la spec 146)

**Pedido de Luis (29-dic-2026):** si llega mercancía sin nuestro QR, no se entiende cómo agregarla; la pantalla solo
parece dejar escanear.

## Cómo queda
- «Llegó mercancía» abre con las tres formas a la vista: elegir de la lista, producto nuevo, o escanear el código de
  barras del empaque. Dice que no hace falta nuestro QR.
- «Elegir de la lista» muestra el catálogo por nombre, con ícono de categoría y existencia. Escribir lo acorta.
- «Producto nuevo» pide nombre y qué es; el código del empaque es opcional. Si ese código ya es de otro, avisa.
- Con la entrada empezada, las dos formas sin código siguen arriba de la lista.
- Un código desconocido ofrece «Ya lo vendemos, buscarlo por nombre», para no duplicar productos.
- En el celular el pie con «Guardar entrada» queda arriba de la barra de abajo, que lo tapaba.

## Fuera de alcance
- Guardar el código del empaque en un producto que ya existe desde esta pantalla (hoy se hace en su ficha).

## Verificación
- [x] Pruebas unitarias y recorrido con emuladores: elegir, dar de alta, código desconocido y guardar, como
  administrador y como veterinaria.
- [ ] Cypress
- [ ] Revisión con una cuenta real
