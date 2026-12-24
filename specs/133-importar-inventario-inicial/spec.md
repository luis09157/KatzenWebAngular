# Spec 133 — Importar productos y conteo inicial del almacén

**Pidió:** Luis (23 dic 2026): la clínica va a hacer el inventario y registrar todo su producto; quiere «importar su lista existente» y «dar de alta producto nuevo rápido». Nivel **L3** (inventario: datos que comparte la app móvil). Sin cambio de reglas de base de datos ni de Functions.

> Nota de guardrails: la decisión de 2026-09 «sin importador Excel» es para **clientes y pacientes** (datos clínicos). Esta spec importa **productos**, a petición explícita de Luis.

## Problema
- Para cargar el inventario había que dar de alta producto por producto y luego ajustar existencia uno por uno (ajuste solo de a uno).
- Al dar de alta con «Existencia inicial», las piezas se escribían directo en `stock_actual`, sin movimiento: el historial del producto no explicaba de dónde salieron.
- Dos productos sin código de barras chocaban («Ya existe un producto con este código») porque el vacío contaba como código repetido.
- La lista de productos tronaba si un producto no tenía nombre (`a.nombre.localeCompare`).

## Arreglo
### Importar / contar (Catálogo de productos → «Importar / contar»)
1. **Elegir:** subir .xlsx o .csv, o pegar celdas de Excel. Descargas: «Lista para contar» (catálogo actual con columna «Contado» vacía) y «Plantilla vacía».
2. **Revisar:** antes de guardar se ve cada fila con lo que va a pasar: **Nuevo**, **Se actualiza** (existencia, precio, ubicación), **Sin cambios** o **Con error** (con el motivo en palabras). Tarjetas para filtrar, descarga de filas con error. Opciones: sumar repetidos (mismo producto en dos anaqueles), actualizar precios, categoría por defecto.
3. **Guardar:** barra de avance; si una fila falla, se anota y siguen las demás. Al final, lista de las que no se guardaron.
- Reconoce encabezados comunes («Producto», «Descripción», «Clave», «SKU», «Cantidad», «P. Venta», «Departamento», «Anaquel»…), aunque haya un título arriba. «Contado» gana a «Existencia en sistema».
- Encuentra productos por código de barras o código de Eleventa (sin importar espacios o mayúsculas) y, si no traen código, por nombre exacto (sin acentos). Si hay dos productos con ese nombre, pide el código; si el nombre coincide pero el código es otro, no adivina.
- Números con `$`, miles y decimales de los dos estilos; categorías y unidades en palabras comunes; caducidad `dd/mm/aaaa`, `mm/aaaa` o fecha de Excel.
- Celda de existencia vacía = no se toca; `0` = se acabó.
- **Volver a importar el mismo archivo no duplica nada** (lo que ya quedó igual sale «Sin cambios»). Si algo falla a la mitad, se sube otra vez.
- Producto nuevo: alta + movimiento `entrada` «Inventario inicial (importado)» en una sola escritura. Existente: `ajuste` «Conteo de inventario (importado)» al número contado. Ajustar existencias exige supervisor (igual que el ajuste manual).
- La ubicación solo se pone si el producto no tenía.
- Lector de .xlsx propio con `fflate` (ya venía con jsPDF; se fija en 0.8.2) y el DOMParser del navegador: sin la librería `xlsx` de npm (fallas de seguridad conocidas). `.xls` viejo: pide guardarlo como .xlsx o CSV. CSV de Excel en Windows (acentos Windows-1252) se lee bien.

### Alta rápida
- «Guardar y agregar otro» en el alta de producto: guarda, se queda abierto con la misma categoría, unidad e IVA, limpia nombre/precios/código y pone el cursor en el nombre. Abajo dice cuántos van.

### Correcciones
- `crearProducto`: la existencia inicial entra como movimiento `entrada` «Inventario inicial (alta de producto)», junto con el producto en una escritura.
- Código vacío ya no cuenta como repetido.
- Ordenar productos y proveedores sin nombre ya no truena.

## Contratos de datos
Sin campos nuevos. Productos nuevos con los mismos campos que el alta manual; movimientos `entrada`/`ajuste` con `motivo` nuevo.

## Rollback
Revertir el commit. Los productos y movimientos creados son registros normales.

## No incluido
- Conteo en vivo con lector de código (pantalla de conteo continuo) y desde el celular: Luis no los eligió para esta etapa.
- Lotes/caducidad por lote.
