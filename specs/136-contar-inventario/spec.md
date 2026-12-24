# Spec 136 — Contar inventario con lector de código

**Pidió:** Luis (23 dic 2026): mejorar el inventario; eligió «contar con lector de código», «diseño nuevo», «lotes y caducidades» y «algo no funciona». Esta spec es la primera. Nivel **L2** (pantalla nueva; escribe con el mismo `importarFilas` de la spec 133, sin campos nuevos).

## Qué hace
Inventario → **Contar inventario** (`/admin/inventario/conteo`; botón «Contar» en el Catálogo y «Contar inventario» en el resumen de Inventario).
1. Escanear el código (el lector escribe el código y Enter) o escribir el nombre; con una sola coincidencia, Enter la elige.
2. Escribir cuántos hay y Enter («Guardar y seguir»). El cursor regresa al buscador para el siguiente.
3. Si el producto ya se contó: «Sumar (otro anaquel)» o «Corregir».
4. Código que no existe: «Dar de alta» abre el alta de producto con ese código ya puesto; al guardarlo queda listo para contar.
5. Lista de lo contado con «Cuadra / Faltan N / Sobran N», corregir o quitar. Resumen: contados, con faltante, con sobrante, sin contar (toque para ver cuáles faltan y contarlos desde ahí).
6. «Terminar y ajustar inventario»: compara con la existencia de ESE momento (si se vendió mientras contaban, no se descuadra), ajusta solo lo que cambió (cada uno queda como «Conteo de inventario (importado)» en Movimientos) y limpia la lista. Exige supervisor, como el ajuste manual. Si alguno falla, se queda en la lista para reintentar.
- Lo contado se guarda en el navegador mientras se cuenta (`katzen.inventario.conteo.v1`): si se cierra la página o se va la luz, no se pierde.

## Archivos
`inventario/conteo/conteo.util.ts` (lógica pura) + spec (9 casos); `conteo.component.*` + spec (8 casos); ruta en `inventario-routing.module.ts`; botones en Catálogo y resumen de Inventario. Ajuste del estilo 2027: la tarjeta que agrupa banner y lista ya no lleva franja de color.

## Rollback
Revertir el commit. No hay datos nuevos.
