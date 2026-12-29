# Guardrails para agentes — KatzenVet

Checklist **obligatoria** antes de implementar. Complementa `constitution.md` (principios) y `domain-context.md` (dominio).  
**No** sustituye la guía QA completa (`specs/templates/qa-validation-guide.md`).

**Última revisión:** 2026-10-04 · Specs **075**–**094** (094 in_progress: machotes + preview + PDF/WA; firma diferida)

---

## ANTES DE CODEAR (en este orden)

1. **Leer** `specs/memory/constitution.md` (siempre).
2. **Leer este archivo** (`agent-guardrails.md`).
3. Si toca entidades, flujos clínicos, RTDB o portal → **leer** `specs/memory/domain-context.md` (secciones relevantes).
4. **Clasificar L1 / L2 / L3** (`.cursor/rules/sdd-workflow.mdc`). Ante duda → nivel superior.
5. **Buscar en** `specs/INDEX.md` **y** `rg` / tabla anti-duplicación abajo — **antes** de reinventar o abrir carpeta nueva. No inventar segundo POS, segundo expediente, segundo wizard de alta, etc.
6. Si hay spec activa (`specs/NNN-*/`): leer `spec.md` (+ `plan.md`/`tasks.md` si existen) y **no salirse del alcance**.
7. Si el cambio cruza módulos → consultar `specs/memory/module-map.md` (límites Admin / Portal / Landing / Core).
8. **Proponer el plan a Luis y esperar su ok** antes de la primera edición: archivos que se tocan, qué se deja intacto, cómo el cambio no rompe el flujo que ya funciona. Regla `.cursor/rules/no-romper-lo-que-funciona.mdc`.
9. Solo entonces: implementar. Diff mínimo. Reutilizar `core/` y `shared/` antes de duplicar. Lo que ya funciona no se mueve.

---

## DESPUÉS DE CODEAR / AL CERRAR (obligatorio)

Las specs y la memoria deben **actualizarse en la misma entrega** para no repetir código ni retrabajar. Proceso: spec **078**.

1. **Actualizar `tasks.md`** de la spec activa: registro QA del nivel + **qué se extrajo / dónde vive el código** (ruta de utils, módulos, callables).
2. Si extrajiste utils/módulos o cambió un límite Admin/Portal/Core → **`specs/memory/module-map.md`**.
3. Si hubo **decisión de negocio** nueva → fila en «Decisiones tomadas» aquí **o** nota en `domain-context.md` (no solo en el chat).
4. Si cambió `Estado:` o el nombre/título de la spec → `node scripts/specs-index.mjs`.
5. Antes de la **siguiente** feature: re-chequear INDEX + esta tabla anti-duplicación + `module-map` — no abrir un segundo camino paralelo.

Checklist corta también en plantilla `specs/templates/module-tasks.template.md` («Memoria actualizada»).

---

## Prohibiciones duras (siempre)

| # | Prohibido | Alternativa |
|---|-----------|-------------|
| 1 | `git commit` / `git push` / `firebase deploy` sin autorización **explícita** de Luis Alfonso Niño Martínez | Documentar pasos; pedir OK |
| 2 | Conectar, leer o escribir producción (`katzen-a0e3e`) | Localhost, emuladores Firebase, mocks (`src/app/core/testing/mock-data.ts`) |
| 3 | Cambios RTDB destructivos / renombrar nodos que consume la app móvil | Solo **aditivo** (campos/nodos opcionales) |
| 4 | Rewrite masivo de la app o refactor fuera de la spec activa | Plan + cortes seguros; confirmar con Luis |
| 5 | Importador Excel de clientes/pacientes a producción | **No construir** (decidido 2026-09). PDV Firebird = spec **064** (`scripts/pdv-eleventa`), no Excel clínico |
| 6 | Agendar citas desde portal dueño | Portal = **solo lectura** de citas (spec **074**). Solicitud futura `CitasSolicitud` solo documentada |
| 7 | Exigir cliente registrado para venta petshop/mostrador | Mostrador (`__mostrador__` / `esMostrador`) es válido (specs **046**, **065**, PLAN-UX) |
| 8 | Usar `Cliente.expediente` como folio de mascota | Folio clínico = `Mascota.expediente` (spec **068**) |
| 9 | Copy «Baja lógica» / «Dar de baja» en UI | UI siempre **«Borrar»**; técnicamente `activo: false` |
| 10 | `mat-dialog-title` en diálogos admin | `admin-dialog-shell` + `h2.admin-dialog-title` |
| 11 | Alterar, mover, renombrar o “limpiar” código que ya funciona sin que Luis lo haya pedido | Solo el diff del pedido. Plan en el chat y ok **antes** de editar (`.cursor/rules/no-romper-lo-que-funciona.mdc`, constitución §6) |
| 12 | Entregar un cambio de módulo sin haber agregado, editado y borrado un registro de prueba en esa pantalla | Entrar al módulo en localhost, recorrer esas acciones y borrar el de prueba. No tocar registros reales. Registrar en `tasks.md`. Regla `qa-antes-de-entregar.mdc`, constitución §4 |

---

## Decisiones de negocio ya tomadas (065–074) — no reabrir

Lista corta. Detalle en la spec citada / `domain-context.md` §11.

| Tema | Decisión | Spec |
|------|----------|------|
| Venta rápida POS | Abre en mostrador; cliente/mascota solo si el servicio es clínico | **065**, PLAN-UX |
| Kits POS | Explotan `kitComponentes`; sin BOM **no** inventar componentes | **070** |
| Turno / ticket | `Caja/Turnos/{fecha}` aditivo; folio `KV-YYYYMMDD-NNN`; ticket 80 mm | **071** |
| Menú / roles | 6 grupos; `STAFF_MODULE_ACCESS` por rol (ya no `*` para todos) | **072** |
| Expediente visible | Folio en **mascota**; Excel clínico 1 fila = 1 mascota; **sin** import Excel en repo | **068** |
| WhatsApp recordatorios | Canal `wa.me` + métrica uso; no reemplaza FCM | **066** |
| Respaldo RTDB | Backup semanal Storage; restore = Luis + destructivo documentado | **067** |
| Doble clic fila | = Ver detalle; `.row-actions` con `stopPropagation` | **073** |
| Portal dueño | Cartilla + baños + avisos UX; citas **read-only**; no wizard agendar | **074** |
| Resend | **Activado** 2026-08-26 (038). Pendiente dominio propio (Fase B). No “re-diferir” ni re-implementar mailer | **038** |
| Hosting | Una versión live; no historial como backup (063) | **063** |
| 048 / 049 / 050 | **Superseded** → **054** | INDEX |
| Cerrar sesión admin | Tras GuestGuard 051: nunca bootstrapear Auth residual sin marcador Katzen; logout espera `signOut` asentado | **051** follow-up 2026-10-02 |
| UI celular | Diseño **portrait-first** (vertical); POS split escritorio solo ≥1024px | **055** ola 1.8 |
| Hub Inventario | No listar cientos de alertas en el dashboard; resumen + módulo Alertas | **061** follow-up 2026-10-02 |
| Listas de avisos | Siempre `.admin-dense-list` / fila ~48–56px; detalle con icono `info`; docs regla 14 + **061** US-5 | **061** + `ADMIN-UI-ARCHITECTURE` |
| Sidenav admin | Auto-hide ~15 s + hamburguesa para reabrir; no menú fijo permanente en desktop (regla 15) | **061** US-6 |
| PWA install | Dos manifests: portal (`scope /portal/`) y clínica (`scope /admin/`); swap por ruta; no un solo ícono para ambos | **087** |
| Borrar personal | `updateStaffUser` no debe fallar si falta Auth; soft-delete RTDB + tolerar `user-not-found` | **088** |
| Baño ≠ SKU Petshop | Servicios baño/peluquería **no** se dan de alta en inventario Petshop para «dar de baja» stock. Viven en `/admin/banios` + tarifas Finanzas **022**; cobro = riel POS **Peluquería** (pendientes / Nuevo baño). `productoDescuentaInventarioPos` = false para `BACO*` y tarifas baño/corte. En Petshop solo insumos físicos (`categoria: peluqueria` tipo shampoo). Residual PDV `BACO*` en Inventario: no borrar prod; L1 opcional = ocultar del riel Petshop | **022**, **085**, **064** |
| Pensión tarifas | Oficiales/día: 250/300/400 (+ gigante 500 Fase 1); util `pension-tarifas`; no mezclar con baño/corte | **089** |
| Fechas admin | `app-datepicker-field` (ISO `yyyy-MM-dd`); clic abre calendario; **no** `type="date"` nativo | **090** |
| Timestamps baño | `created_at`/`updated_at` = `formatLocalDateTimeStamp()` (naive local); display = `formatearFechaLocalEs` — **nunca** `toISOString().slice` ni `new Date('yyyy-MM-dd')` (desfase UTC±1 día en MX) | **090**, **085** |
| Pensión en POS | Riel **Pensión** lista estancias por cobrar (no productos fake); línea `categoria: pension` + `descripcionCobroPension` | **091** |
| Ticket digital / PDF | HTML/CSS + PDF (`jspdf`) para compartir; térmico 80 mm intacto; `wa.me` **no** adjunta PDF (Web Share o descarga + adjunto manual) | **092** |
| Loading post-éxito | **Nunca** `await` diálogos post-éxito (Swal PDF/WhatsApp/imprimir, `navigator.share`, jspdf) **dentro** del `try` que tiene `LoadingService.show(…)` antes del `finally { hide() }`. Orden canónico: persistir → `finally` `hide()` → luego ofrecer acciones. Ref: `visita-dialog` `confirmarCobro`. Script `check-loading-antipattern` solo cubre `show→close`; esta regla es revisión de código. | **005**, **092** |
| RTDB sin `undefined` | Firebase rechaza `undefined` en **cualquier** profundidad. Sanitizar con `omitUndefinedRtdb` / `sanitizeVisitaLinea(s)ForRtdb` antes de `push`/`update` de Estancias y `Visitas.lineas` (no solo nivel raíz). Campos típicos opcionales: `costo_dia`, `citaId`, `banioId`, `pensionId`. | **089**, **091**, **092** |
| Taxonomía servicios clínica | Tipos UI: `consulta` \| `diagnostico` \| `procedimiento` \| `otro`. Domicilio = `esDomicilio?` (no tipo). Legacy `tipo: domicilio` → flag + tipo efectivo consulta. `procedimiento` → línea/caja `cirugia`. Sin riel POS Domicilio. Migración masiva: script dry-run `migrate-servicios-clinica-domicilio.mjs` (apply prod solo Luis). **Sin** categoría caja `diagnostico` hasta OK P&L (sigue bucket `consulta`). | **093** (Fase 1+2 código; apply prod pendiente Luis) |
| Consentimientos documento | Machotes borrador en código (7 tipos); preview + PDF + WA con límite 092. Firma digital/papel con evidencia = Fase C tras decisión Luis. Textos = borrador clínico revisable (no certificado legal). | **094** |
| KPIs admin debajo | En CRUD admin el orden es banner + CTA + listado primero; `app-admin-kpi-grid` **abajo**. Dashboard `/admin/inicio` es excepción (analytics = contenido). | **061** follow-up 2026-10-18 |
| Listas CRUD shell | Banner + hint + data-panel van dentro de **`.admin-list-shell`** (una composición; no cards sueltas). CSS `admin-page-layout.scss`. Ref: `/admin/banios`. | **061** follow-up 2026-10-18 shell |
| Listas con fecha de servicio | Default **Hoy + Mañana**; historial solo al buscar. Util `listado-hoy-manana.util`. Sin agenda diaria → no forzar Hoy/Mañana. | **085** / **061** 2026-10-18 |
| Citas, Peluquería y Pensión | **Filtros de agenda** arriba de la lista: Pendientes (default: Atrasados → Hoy → Mañana → Próximos días) · Hechos · Por cobrar · Pagados · Todos. «Hecho» y «pagado» son filtros separados. Tarjetas de números clicables. Util `agenda-filtros.util` + `AgendaListadoState`. Vacunas, Recordatorios, Historiales y Consentimientos siguen con Hoy + Mañana. | **097** (Luis, 2026-10-26) |
| Caja y fechas | Movimiento de caja = **día en que entra/sale el dinero** (no el del ticket/servicio). Antes de `push`/`set` en RTDB usar `sinUndefined()`. Fechas de UI con `KatzenDateModule` (nunca `MatNativeDateModule`: lee dd/mm al revés). Corte: complementario si ya hubo corte; retiro → `fondoSiguiente`. | **098** (Luis, 2026-10-26) |
| Menú Pacientes (directorio) | **Una sola entrada «Pacientes»** (Luis, 2026-10-26): no volver a separar «Buscar paciente». Veterinario (2026-10-25) y recepción (2026-10-26) ven `/admin/pacientes-admin`; peluquero no: desde el 2026-12-29 (spec 158) solo tiene Peluquería y entra directo ahí. La veterinaria también baña sin cambiar de perfil. RTDB ya permite a todo staff escribir `Mascota`. | `staff-role.config.ts`, `admin-main-layout` (`rutaPacientes`) |
| Tablas admin móvil | Scroll-x usable: `.table-scroll` + `min-width` tabla ~880px (nunca ≤560). No comprimir columnas. `.row-actions.hide-mobile` se oculta ≤900. Card-rows (opción B) diferido. | **061** 2026-10-18 |
| Calendario en Hoy | En `/admin/inicio`, mes + lista del día debajo de las 3 cards. Cada día: citas + baños de esa `fecha_banio` (activos, no cancelados) + estancias cuyo rango ingreso–salida cubre el día. Clic cita = detalle; peluquería = `/admin/banios`; pensión = `/admin/pension`. El **modal del día** (doble clic en el día) muestra lo mismo: citas con detalle + filas de peluquería/pensión con «Ver en …». Paneles y rieles de cobro siguen aparte. | **072** follow-up 2026-10-25 |
| Nuevo baño / picker | En `banio-dialog`: **sin** alta rápida (`permitirCrear=false`); altas en Clientes/Pacientes. Búsqueda dual dueño **o** mascota (`busquedaDual`); elegir mascota rellena dueño. CTAs crear del picker van **debajo** del campo (no solapan hints). | **085** / **029** 2026-10-18 |
| Nueva cita / picker | Mismo patrón que baño: `cita-dialog` con `permitirCrear=false` + `busquedaDual=true`; sin «+ Cliente nuevo» / «+ Agregar mascota». | **085** / **003** / **029** 2026-10-18 |
| Nuevo baño / precio | Rápido **y** Completo: **solo** «Precio a cobrar» (`precio_total`). Sin UI de costo/margen en el diálogo. Tarifas tamaño prefilling `precio_total` + `costoEstimado` en background (Finanzas **022**). | **085** / **022** 2026-10-18 |
| Baño costo/margen | `costoEstimado` / margen = **KPIs internos automáticos** (tarifas). **NO** se cobran en POS; cobro = `precio_total`. Sin costo → KPI margen N/A parcial (no reabrir UI confusa). Edición de tarifas = Finanzas. | **022**, **085** 2026-10-18 |
| Baño tamaño XL | `tamano_perro: 'xl'` aditivo (extra grande/gigante) + key `xl` en `DefaultsBanioPorTamano`; fallback código `TARIFAS_BANIO_FALLBACK` si RTDB 0/ausente (mismo patrón pensión gigante **089**). No romper P/M/G. | **022** / **085** 2026-10-18 |
| Tipos baño Rápido / Completo | Alta de peluquería: un solo formulario con los seis servicios juntos. Precio opcional; sin precio el listado dice «Falta el precio» y no se manda a cobrar. «Ya lo pagaron» no depende del estado. La opción de mascota muestra raza y edad. Tipos viejos no se reescriben. | **085** 2026-10-24 |
| Expediente nuevo | El folio del Excel está en el dueño (`260115`). Se copia a la mascota y el alta nueva sigue esa serie (`260116`): dos dígitos de año, 0 fijo, consecutivo. No reescribe un número que la mascota ya tenga. | **068** 2026-10-24 |
| Llegó un paciente | Vive en Hoy. En Citas no va: ahí solo se agenda. La mascota se agrega en la ficha del cliente, con el dueño ya puesto. | 2026-10-24 |
| Descuentos y efectivo | `monto` de la línea ya trae el descuento restado: nunca volver a restarlo. Descuentos, retiros, cortes anteriores y anular corte: `AuthProfileService.puedeAutorizarCaja()` (administración y dueños). Un retiro no es gasto: va en `Caja/Efectivo`. | **147** |
| Menú Clientes | Clientes va junto a Pacientes. Consentimientos, historiales y vacunas no van en el menú: se abren dentro del expediente. Inventario y administración se quedan en Más. | 2026-10-24 |

---

## Reglas contradictorias — fuente de verdad

| Tema | Fuente canónica | No usar como verdad |
|------|-----------------|---------------------|
| Resend | `specs/038-resend-correo-portal/notas-resend.md` + AGENTS.md (activado) | Textos viejos de “Resend diferido al final” en backlog sin actualizar |
| UI admin | `docs/ADMIN-UI-ARCHITECTURE.md` + rule `admin-ui-architecture.mdc` (`alwaysApply: false`, globs `src/app/**`) | Inventar layouts / cards ajenos |
| Niveles QA | `sdd-workflow.mdc` + `qa-validation-guide.md` (solo L3 completa) | Duplicar checklist de 17 filas en rules always-applied |
| Acceso staff por URL | `staff-role.config.ts` (**072**) | Política 011 “todo es `*`” (histórico) |
| Expediente | `folio-expediente-paciente.util.ts` + **068** | `Cliente.expediente` como folio de paciente |

---

## Anti-duplicación — no reimplementar

Antes de crear un util/diálogo/flujo nuevo, **reutilizar** lo existente. Detalle de límites: `module-map.md`.

| Qué buscas | Ya vive en | Spec |
|------------|------------|------|
| Copy / mensajes POS | `visitas/pos-copy.util.ts` (`partesDescripcionLineaTicket` = título/meta Ticket) | **075** / UI ticket |
| Pasos wizard POS / destino | `visitas/pos-wizard.util.ts` | **076** |
| Hints / bloqueos / puedeGuardar POS | `visitas/pos-bloqueo.util.ts` | **076** |
| Sheets táctiles (qty, escáner, monto) | `visitas/pos-sheet.util.ts` | **077** |
| Sheets UI (panel / cantidad / scanner / carrito) | `visitas/pos-sheet-panel|cantidad|scanner|carrito.component` | **081**, **082** |
| Orquestación guardar/cobrar POS | `visitas/pos-orquestacion.util.ts` | **079** |
| Persistir ticket + salidas kit/stock POS | `visitas/pos-persistir.util.ts` | **080** |
| Ticket WhatsApp POS | `visitas/pos-ticket-whatsapp.util.ts` | **071** / POS |
| Ticket digital HTML/PDF | `visitas/ticket-digital.util.ts` (reutiliza `buildTicket80View`) | **092** |
| Ticket térmico 80 mm | `visitas/ticket-80mm.util.ts` + `.ticket-80` print | **071** |
| Folio expediente mascota | `core/utils/folio-expediente-paciente.util.ts` | **068** |
| Recordatorio → `wa.me` | `recordatorios/recordatorio-whatsapp.util.ts` | **066** |
| Alta «Llegó un paciente» | `alta-rapida/` (+ `alta-rapida-atencion.helper` + `alta-rapida-prefill.util`) — diálogos con `paciente_id` **no** vuelven a pedir dueño/mascota | **070**, **085** |
| Login errors / FCM copy | `core/utils/login-error-copy` · `fcm-copy` | **076** |
| Tope lectura RTDB en login | `core/utils/rtdb-read-timeout.util` (`settleLoginRoute`) + `AuthProfileService.resolveAccess`. Si el socket no responde: claims o el formulario, nunca outlet vacío. El splash de `app.component` se apaga después de ese tope | **051** follow-up 2026-10-21 |
| Listas densas de notificaciones/alertas | `styles/admin-dense-list.scss` (`.admin-dense-list` / `.admin-dense-row`) + detalle Swal/info | **061** US-5 |
| Auto-hide / toggle menú lateral admin | `layouts/admin-main-layout.component.ts` (`SIDENAV_AUTO_HIDE_MS`, hamburguesa) | **061** US-6 |
| PWA dual (portal / clínica) | `pwa-manifest.util` + `PwaManifestService` + `PwaInstallService`; manifests en `src/manifest*.webmanifest`; CTA clínica en `/admin/login` | **087** |
| Tarifas pensión / día | `pension/pension-tarifas.util.ts` + fallback en `DefaultsPensionService` | **089** |
| Cobro pensión (texto línea) | `pension/pension-cobro.util.ts` (`descripcionCobroPension` / `conceptoCajaPension`) — siempre categoría `pension` | **089** F2 |
| Cola pensión en POS | `visitas/pendientes-pension.util.ts` + riel `pension` en `pos-rieles` / `visita-dialog` | **091** |
| Abrir una fecha guardada en un formulario de editar | `core/utils/fecha-formulario.util.ts` (`fechaParaFormulario`, `mismaFechaMinuto`) — nunca `split('-')` ni la cadena directa al datepicker. El diálogo recibe el registro original, no la fila con textos | **127** |
| Regresar productos de un ticket (devolver / borrar) | `InventarioService.regresarAlInventario` + `salidasDeLinea` (`visitas/pos-devolucion.util`): una sola escritura, kits = componentes | **127** |
| Base RTDB en memoria para pruebas | `core/testing/rtdb-memoria.ts` (rechaza `undefined`, `update` todo o nada, transacciones) | **127** |
| Omitir `undefined` RTDB | `core/utils/omit-undefined-rtdb.util.ts` (`omitUndefinedRtdb`) — Estancias / payloads anidados | **089** / **091** |
| Líneas visita RTDB-safe | `visitas/visita-linea-rtdb.util.ts` (`sanitizeVisitaLinea(s)ForRtdb`) antes de escribir `Visitas.lineas` | **091** / **092** |
| Mensajes al usuario | `core/ui/katzen-swal.ts` (modal por tipo) y `core/ui/mensajes.ts` (`mostrarFalla`). Rojo solo si falló el sistema; un dato que falta es alerta; rechazo por dato = `ErrorDeDato` | **084**, **149** |
| Loading global | `LoadingService` + `LOADING_MESSAGES` + `wrap`/`finally`; **nunca** `show()` antes de `dialogRef.close()`; **nunca** `await` Swal/share/PDF post-éxito dentro del `try` con `show` (hide primero); `forceHide` solo recuperación; check `scripts/check-loading-antipattern.mjs` (solo patrón show→close) | **005**, **092** |
| Grids densos / catálogo POS | Nombre visible; CSS global overlay; baños `BACO` → `productoDescuentaInventarioPos` (no `productoSinStock` ciego). Lecciones en **084** US-7 | **084** |
| Captura rápida baño | `banios/banio-captura-rapida.util.ts` + diálogo modo Rápido/Completo | **085** A |
| Listado baños Hoy+Mañana / búsqueda | `banios/banio-listado-filtro.util.ts` — default hoy+mañana; búsqueda abre historial; CSV = filas visibles | **085** B.1 |
| Listado agenda Hoy+Mañana (genérico) | `core/utils/listado-hoy-manana.util.ts` — citas/pensión/recordatorios/vacunas/consentimientos/historiales; sin agenda (clientes/usuarios/inventario) = solo shell + búsqueda | **085** / **061** |
| Cola mostrador baños | `visitas/banio-cola-mostrador.util.ts` + `pendientes-visita.util.ts` (`vincularBaniosHuerfanosEnLineas`) — solo completados del día; al cobrar con `banioId`/`visitaId` salen; no «Nuevo baño» huérfano si hay notas | **085** |
| Cola clínicos vacuna/consulta | `visitas/pendientes-clinicos.util.ts` — aplicadas/historial del día en POS + por cobrar; `vacunaId`/`historialId` al cobrar | **086** |
| Servicios clínica / taxonomía | `servicios-clinica/` (`hidratarServicioClinica`, `esServicioDomicilio`, `categoriaLineaDesdeServicioClinica`, `planPatchMigracionDomicilio`, `contarKpisServiciosClinica`) + script `scripts/migrate-servicios-clinica-domicilio.mjs` — no segundo catálogo ni riel Domicilio ni categoría caja `diagnostico` sin OK Luis | **056**, **093** |
| Consentimiento PDF / plantilla / WA | CRUD **037**; plantillas `consentimiento-plantillas.util` + HTML `consentimiento-documento.util` + PDF/WA `consentimiento-pdf.util` (reusa `descargarBlob`/`puedeWebSharePdf` **092**). Preview en diálogo/lista. **Firma canvas/Storage = Fase C**. No WhatsApp Business API | **037**, **092**, **094** |
| Borrar un servicio con ticket | `visitas/borrar-servicio.ts` (`ticketAlBorrar`): avisa, lo quita del ticket abierto o no deja si ya está cobrado | **155** |
| Agenda de una mascota borrada o fallecida | `pacientes/pendientes-paciente.util` (`cancelarAgendaPaciente`) | **155** |
| Fecha / edad / timeline expediente | `pacientes/paciente-fecha.util` (`edadParaMostrar`) · `paciente-timeline.util` | **077** |
| Pickers cliente/paciente/producto | `shared/admin/` | **029**, **044** |
| Timepicker | `shared/timepicker/` | **004** |
| Datepicker / fechas ISO | `shared/datepicker/` (`app-datepicker-field`, `datepicker.util`) | **090** |
| Venta rápida / mostrador | flujo en `visita-dialog` + utils POS + sheets UI (**081**–**082**) | **065**, **046**, **079**–**082** |
| Correo portal (Resend) | Functions 038 — **no** segundo mailer | **038** |

---

## Al entregar

- Cumplir **DESPUÉS DE CODEAR / AL CERRAR** (arriba).
- Reportar `npm run build` (exit code). Lint: 0 errores.
- Mantener `npm start` vivo si hubo cambio UI.
- L2/L3: registro corto en `tasks.md`; `spec.md` → `done` solo con validación del nivel.
- Regenerar índice: `node scripts/specs-index.mjs`.
- **Sin** commit / push / deploy salvo que Luis lo pida en el mismo mensaje.
