# Spec 122 — Archivos (Storage) solo para el personal

**Pidió:** Luis (16–17 nov 2026, plan de trabajo etapa W-3). Origen: revisión del 16 nov 2026, punto W6. Nivel **L3** (reglas de producción): requiere autorización explícita para publicar.

## Problema
`storage.rules` permitía leer, subir y borrar con solo tener sesión (`request.auth != null`). Un cliente del portal (role `client`), una cuenta de personal dada de baja (role `none`) o una cuenta sin rol podían leer, subir o borrar fotos de historiales clínicos, clientes, mascotas e inventario de cualquiera. RTDB ya exige `role == 'staff'` desde la spec 115.3; Storage se quedó atrás.

## Arreglo
- `storage.rules`: función `esPersonal()` = `request.auth.token.role == 'staff'` en lectura, escritura y borrado de las 6 rutas. Límites de tamaño y tipo sin cambio. Todo lo demás sigue denegado.
- Pruebas: `scripts/storage-rules-test.mjs` (emulador) + workflow `.github/workflows/storage-rules-test.yml` (corre en cada PR que toque las reglas).

## Impacto
- **Portal:** no muestra archivos de Storage (verificado en `src/app/portal`, 2026-11-16): no pierde nada.
- **Web y app nueva:** solo las usa personal con role `staff`: sin cambio.
- **Fotos ya guardadas:** se siguen viendo por su URL de descarga (trae su propio token). Lo que se cierra es listar, subir y borrar.
- **App vieja de Kotlin:** ya no tenía acceso a datos desde la spec 115.3.

## Publicación (Luis)
`firebase deploy --only storage --project katzen-a0e3e`
Rollback: `git revert` del commit + el mismo comando.
