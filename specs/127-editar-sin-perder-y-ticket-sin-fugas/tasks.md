# Tasks — Spec 127

- [x] `core/utils/fecha-formulario.util.ts` (nuevo).
- [x] Consultas: `historial-dialog` (`conservarLoQueElFormularioNoTrae`), `historiales.component` (la fila conserva `fecha_registro`).
- [x] Recordatorios: `recordatorio-dialog` (`cambiosDeEdicion`, bitácora sin `undefined`), `recordatorios.component`, `recordatorios.service` (`asegurarRefuerzoDesdeVacuna`).
- [x] Vacunas: `vacuna-dialog`, `vacunas.component`, `vacunas.service` (`actualizarVacuna`).
- [x] Inventario: `inventario.service` (`registrarEntrada`, `registrarMovimiento`, `actualizarProducto`, `regresarAlInventario` nuevo), `producto-dialog`.
- [x] Tickets: `visitas.service` (`buscarVisitaAbiertaDelDia`, `obtenerOCrearVisitaDelDia`, `devolverLineas`, `bajaLogicaVisita`), `pos-devolucion.util` (`salidasDeLinea`, `lineaDescontoInventario`), `pos-persistir.util` (kits).
- [x] Pruebas con base en memoria (`core/testing/rtdb-memoria.ts`): `editar-registro-completo.spec.ts`, `inventario-guardar.spec.ts`, `ticket-un-solo-y-borrar.spec.ts`.
- [x] Memoria: `module-map`, `agent-guardrails`, `INDEX`.

## Registro QA — 2026-12-22 (localhost + emuladores, datos ficticios)
- `npm run lint` 0 errores · `npm run test:ci` 855 pasan · `npm run build` y `check:mobile` sin errores nuevos.
- Las pruebas nuevas se corrieron también contra el código anterior: 16 de 19 fallaban (las otras 3 cuidan lo que ya servía). Después se agregó una más: la fecha en la tabla de Consultas.
- En pantalla (admin, 1366 px), comparando el registro antes y después:
  1. Consulta editada desde la lista y desde el expediente: solo cambia lo editado. La lista muestra la fecha (antes «N/P»).
  2. Recordatorio editado desde la lista y desde el expediente: solo cambia lo editado.
  3. Llegó mercancía: 23→26 con su movimiento. Devolución: 21→22, egreso de $300 y movimiento.
  4. Producto: guarda precio; existencias iguales.
  5. Vacuna con próxima dosis: se edita y sigue habiendo un solo recordatorio.
  6. Baño + consulta del mismo cliente: un ticket con las dos líneas.
  7. Ticket con 2 productos y 1 kit: al borrarlo todo vuelve al número inicial. Con pagos no deja borrar. Ya devuelto: no suma otra vez.
  - Crear y borrar en consultas, recordatorios, vacunas y productos; cobro mixto, parcial y resto.
- Sin deploy.
