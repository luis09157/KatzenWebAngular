# Spec 126 — Índice de expediente en Mascota

**Pidió:** Luis (17 nov 2026, «quiero todo lo que sigue», punto C11 del plan de la app). Nivel **L2** (cambio de reglas aditivo: solo un índice).

## Problema
La app móvil revisa que un número de expediente no esté repetido consultando `Katzen/Mascota` con `orderByChild('expediente').equalTo(...)`. Sin `.indexOn`, Firebase manda **todas** las mascotas al celular y filtra ahí (y avisa «Using an unspecified index» en la consola), así que guardar un paciente se vuelve lento conforme crece la base.

## Arreglo
`database.rules.json`: `Katzen/Mascota` agrega `"expediente"` a `.indexOn`. No cambia quién puede leer o escribir.

## Sin cambios
Permisos, datos, pantallas de la web.

## Despliegue
`firebase deploy --only database --project katzen-a0e3e` (con autorización de Luis). Mientras no se despliegue la app sigue funcionando igual, solo más lenta en esa validación.
