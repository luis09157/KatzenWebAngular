# Spec 137 — En celular, tocar una fila abre su detalle

**Pidió:** Luis (23 dic 2026): «continúa con esas cosas que siguen mal». Origen: `check:mobile` marcaba 18 listas que solo abrían el detalle con doble clic. Nivel **L1** (solo pantallas).

## Problema
En celular y tablet no existe el doble clic. En Citas, Peluquería, Pensión, Vacunas, Consultas, Recordatorios, Tickets, Movimientos, Proveedores, Personal (4 listas), Contactos web, Servicios, Consentimientos, baños del expediente y mascotas de la ficha del cliente, tocar una fila no hacía nada.

## Arreglo
- Directiva `appAbrirAlTocar` (`shared/directives/abrir-al-tocar.directive.ts`, exportada en `SharedModule`): con dedo o lápiz (o pantalla táctil / angosta si el navegador no dice el tipo) un toque emite `(abrirAlTocar)`. Tocar un botón, enlace, casilla o menú dentro de la fila NO abre el detalle. Con mouse no cambia nada: sigue el doble clic.
- Las 18 filas llevan `appAbrirAlTocar (abrirAlTocar)="<lo mismo que el doble clic>"`.
- `scripts/check-mobile-css.mjs` reconoce `(abrirAlTocar)`.

## Rollback
Revertir el commit.
