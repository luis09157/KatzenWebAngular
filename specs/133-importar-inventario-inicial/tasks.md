# Tasks — Spec 133

- [x] `importar/tabla-archivo.util.ts` (.xlsx, CSV, pegado) + spec (7 casos, .xlsx armado como Excel).
- [x] `importar/importar-inventario.util.ts` (encabezados, números, categorías, fechas, plan) + spec (33 casos, incluye 3,000 filas < 2 s).
- [x] `inventario.service`: `leerCatalogoCompleto`, `importarFilas`, `crearProductoSinRevisar`; alta con movimiento; sort sin nombre.
- [x] `importar-inventario-dialog` (3 pasos) + spec de componente (6 casos).
- [x] Botón «Importar / contar» en Catálogo.
- [x] «Guardar y agregar otro» en alta de producto + spec.
- [x] Pruebas de guardado con base en memoria (11 casos): alta + entrada juntas, ajuste al contado, precios, reimportar sin duplicar, una fila falla y siguen las demás, supervisor.

## Registro QA — 2026-12-23
- `npm run test:ci`: **933 de 933 pasan**.
- `eslint` de los archivos tocados: 0 errores.
- `ng build`: compila (en la máquina de prueba solo falla incrustar la fuente de Google por red).
- Navegador (Chromium, 1366 px y 390 px), con base en memoria:
  - CSV con título arriba, repetidos en dos anaqueles, precio con `$` y miles, fila sin precio, código inexistente, existencia «muchos»: 9 filas → 1 nuevo, 3 se actualizan, 1 sin cambios, 4 con error con su motivo. Guardar: existencias 5→8 y 7→0 con ajuste, alta con 6 (4+2) y su entrada.
  - .xlsx hecho con openpyxl (hoja «Inventario» movida al frente, fecha de caducidad, formato moneda, texto con «» y &): se leyó la hoja correcta, caducidad 2027-06-30, categoría «Vacunas» → vacuna, «Estética» → peluquería.
  - En celular los botones del pie se acomodan (Importar arriba a lo ancho).
- [ ] QA de Luis en localhost con emuladores: importar su archivo real.
- Sin deploy.
