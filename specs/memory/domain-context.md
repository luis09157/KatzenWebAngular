# Contexto de dominio — KatzenVet Web

Documento vivo de lógica de negocio inferida del código, reglas RTDB y Cloud Functions.  
**Última revisión:** 2026-09-30 · **Fuente:** inspección de código + decisiones de negocio (Luis Alfonso Niño Martínez) · **053** desparasitación ola 1 · **054** cierre operable · **055** POS móvil · **056** catálogo `ServiciosClinica` · **069** Fase 1 UX · **070** Fase 2: asistente «Llegó un paciente»; kits POS explotan `kitComponentes` (N salidas); sin BOM no se inventan componentes · **071** Fase 3: turno `Caja/Turnos/{fecha}`, ticket 80 mm + `Visitas.folio?` · **072** Fase 4: menú 6 grupos; `STAFF_MODULE_ACCESS` por rol; `Katzen/Config/clinica` · **074** portal dueño: cartilla + baños + avisos UX; citas read-only (solicitud futura `CitasSolicitud` solo en spec) · **075** memoria agentes (`agent-guardrails` + `module-map`). Antes de codear: `specs/memory/agent-guardrails.md`.

---

## 1. Visión del producto

KatzenVet es el sistema web de una clínica veterinaria con tres superficies:

| Superficie | Ruta base | Usuarios | Propósito |
|------------|-----------|----------|-----------|
| **Landing** | `/`, `/privacidad` | Público | Marketing, contacto, captura de leads |
| **Admin** | `/admin/*` | Staff clínica | Operación diaria: clientes, pacientes, citas, clínica, inventario, usuarios |
| **Portal** | `/portal/*` | Dueños de mascotas | Consulta de mascotas, vacunas, citas, historial clínico visible, baños, pensión, recordatorios, notificaciones |

**Backend:** Firebase Auth + Realtime Database (`Katzen/*`) + Cloud Functions v2 (`us-central1`).

**Convivencia móvil:** La app móvil consume los mismos nodos RTDB. Cambios deben ser **aditivos** (campos opcionales). Ver `specs/memory/constitution.md`.

---

## 2. Entidades y relaciones

### 2.1 Modelo conceptual

En código, **Paciente** y **Mascota** son la misma entidad; el nodo RTDB es `Katzen/Mascota`.

```mermaid
erDiagram
    Cliente ||--o{ Mascota : "idCliente / cliente_id"
    Cliente ||--o| AuthPerfil : "authUid (portal)"
    Mascota ||--o{ Cita : "paciente_id"
    Mascota ||--o{ HistorialClinico : "paciente_id"
    Mascota ||--o{ Vacuna : "idPaciente"
    Mascota ||--o{ Recordatorio : "paciente_id"
    Mascota ||--o{ Banio : "paciente_id"
    Mascota ||--o{ LogPaciente : "auditoría"
    Cliente ||--o{ Notificacion : "Katzen/Notificaciones/{clienteId}"
    UsuarioStaff ||--|| AuthPerfil : "mismo uid"
    UsuarioStaff }o--|| StaffRole : "perfil / staffRole"
    ProductoInventario ||--o{ Movimiento : "producto_id"
    ProductoInventario }o--|| Proveedor : "proveedor_principal_id"
    OrdenCompra }o--|| Proveedor : "proveedor_id"
    OrdenCompra ||--o{ ItemOrden : "items[]"
    Banio }o--|| Peluquero : "peluquero_id"
    HistorialClinico }o--o| Movimiento : "historial_clinico_id (salida inv.)"
    ContactoWeb }o--|| Landing : "origen landing"
```

### 2.2 Entidades principales

| Entidad | Nodo RTDB | Identificador | Notas |
|---------|-----------|---------------|-------|
| Cliente (dueño) | `Katzen/Cliente/{id}` | UUID (`crypto.randomUUID`) | No confundir con staff |
| Mascota / Paciente | `Katzen/Mascota/{id}` | Push key o UUID | Campos duales: `idCliente` y `cliente_id` |

**Regla UI admin (029):** En formularios que enlazan cliente + paciente, usar `app-cliente-paciente-picker` — **cliente primero, paciente después**, IDs RTDB reales (`cliente_id`, `paciente_id`). No texto libre. Ver `docs/ADMIN-UI-ARCHITECTURE.md` y `specs/029-cliente-paciente-picker/`.

| Usuario staff | `Katzen/Usuarios/{uid}` | Firebase Auth UID | Perfiles: administrador, doctor, recepcionista, peluquero; **futuro:** super_admin / dueño |
| Perfil auth | `Katzen/AuthPerfiles/{uid}` | Firebase Auth UID | Fuente de custom claims |
| Cita | `Katzen/Citas/{id}` | Push key | Baja lógica con `activo: false` |
| Historial clínico | `Katzen/Historiales_Clinicos/{id}` | Push key | Visibilidad portal: `oculto_portal` |
| Vacuna | `Katzen/Vacunas/{id}` | Push key | Campos legacy: `vacuna`, `fechaAplicacion`, `idPaciente` |
| Recordatorio | `Katzen/Recordatorios/{id}` | Push key | Estados: pendiente, completado |
| Baño / peluquería | `Katzen/Banios/{id}` | Push key | Distinto de inventario clínico |
| Producto inventario | `Katzen/Inventario/Productos/{id}` | Push key | Stock transaccional |
| Movimiento inventario | `Katzen/Inventario/Movimientos/{id}` | Push key | Tipos: entrada, salida, ajuste, merma, … |
| Proveedor | `Katzen/Inventario/Proveedores/{id}` | Push key | |
| Orden de compra | `Katzen/Inventario/OrdenesCompra/{id}` | Push key | Folio `OC-{timestamp}` |
| Alerta inventario | `Katzen/Inventario/Alertas/{id}` | Push key | Auto-generadas por stock/caducidad |
| Movimiento de caja | `Katzen/Caja/Movimientos/{id}` | Push key | Ingresos/egresos; categoría + costo/margen opcionales (021); `visitaId?` (032) |
| Turno de caja | `Katzen/Caja/Turnos/{fecha}` | `YYYY-MM-DD` | **071** aditivo; `abiertaEn`, `fondoInicial`, `corteId?` |
| Visita / ticket | `Katzen/Visitas/{id}` | Push key | **032** ticket + CxC; **036** pulido UX; **055** Caja POS móvil (UI; mismos nodos) |
| Plantilla costo servicio | `Katzen/Finanzas/PlantillasCosto/{id}` | Push key | BOM ligero: ítems producto o gasto libre (021) |
| Peluquero | `Katzen/Peluqueros/{id}` | Push key | Catálogo operativo |
| Contacto web | `Katzen/ContactosWeb/{id}` | Push key | Solo create anónimo desde landing |
| Notificación portal | `Katzen/Notificaciones/{clienteId}/{id}` | Push key | Cliente solo puede marcar `leida: true` |
| Notificación clínica | `Katzen/NotificacionesClinica/{id}` | Push key | **052 ola 2** resumen staff; cliente no lee; write Functions |
| Log paciente | `Katzen/Log_Paciente/{pacienteId}/{id}` | Push key | Timeline admin en expediente |
| Audit portal | `Katzen/PortalProvisionLog/{id}` | Push key | Solo lectura staff; write vía Functions |
| Servicio de clínica | `Katzen/ServiciosClinica/{id}` | Push key | **056**/**093** tarifa (no stock): `tipo` consulta\|diagnostico\|procedimiento\|otro + `esDomicilio?`. Legacy `tipo: domicilio` se lee como flag. Baño **no** vive aquí. |
| Config clínica | `Katzen/Config/clinica` | hijo único | **072** aditivo: nombre, logoUrl, horario, ivaDefaultPct, vet default. Staff lee; admin escribe. |

### 2.3 Catálogos auxiliares

| Catálogo | Nodo RTDB | Uso |
|----------|-----------|-----|
| Tipos de vacuna | `Katzen/TiposVacunas` | Admin vacunas |
| Medicamentos | `Katzen/Medicamentos` | Historial / recetas |
| Diagnósticos | `Katzen/Diagnosticos` | Historial clínico |
| Tratamientos | `Katzen/Tratamientos` | Historial clínico |
| Tipos servicio peluquería | `Katzen/TiposServiciosPeluqueria` | Baños |
| Productos peluquería | `Katzen/ProductosPeluqueria` | Baños (no inventario clínico) |
| Servicios de clínica | `Katzen/ServiciosClinica` | **056** POS riel Consulta (no anaquel, no baño) |

### 2.4 Nodos legacy (reglas RTDB, sin UI web activa)

Presentes en `database.rules.json` pero **sin servicios Angular** detectados:

- `Katzen/Venta`, `Katzen/Campaña`, `Katzen/Gasolina`
- `Katzen/Producto`, `Katzen/Productos` (distintos de `Katzen/Inventario/Productos`) — **app móvil los usa activamente**
- `peluqueros` (raíz, fuera de `Katzen/`)

Cambios en nodos legacy deben ser **aditivos**; mejorar web sin romper móvil; migración móvil en fase posterior.

---

## 3. Nodos RTDB — campos clave

### 3.1 `Katzen/Cliente/{clienteId}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `nombre`, `apellidoPaterno`, `apellidoMaterno` | string | Nombre completo en UI |
| `telefono`, `correo` | string | Correo requerido para portal; teléfono 10 dígitos en UI admin (formatos legacy posibles) |
| `telefonoNorm?` | string | **047 ola 3** 10 dígitos MX (aditivo; Functions al vincular/crear) |
| `expediente`, `direccion` | string | Opcionales. `expediente` es del **dueño**, no de la mascota (spec 068). |
| `activo` | boolean | `false` → oculto en listas; baja lógica |
| `fecha_registro` | string ISO | Alta web |
| `sucursalId` | string | Stamp automático (`SucursalContextService`) |
| `authUid` | string | UID Firebase Auth del portal |
| `portalActivo` | boolean | Gate de acceso portal |
| `portalEmail`, `portalProvisionedAt`, `portalProvisionedBy` | varios | Auditoría provision |
| `mustChangePassword` | boolean | Fuerza cambio en primer login portal |
| `fechaBaja` | string | Set en baja lógica |
| `saldoPendiente?` | number | **032** CxC denormalizado (fuente de verdad: Visitas) |

**Índices RTDB:** `authUid`, `correo`, `activo`, `portalActivo`, `sucursalId`.

### 3.2 `Katzen/Mascota/{mascotaId}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `nombre`, `especie`, `raza`, `sexo`, `edad`, `color`, `peso` | varios | Expediente. UI admin típica: `CANINO`, `FELINO`, `CONEJO`, `HURON`, `AVE`, `REPTIL`, `OTRO`. **052:** conejo tipos + hurón hint; ave/reptil/otro **sin** esquema mamífero sugerido. |
| `idCliente` / `cliente_id` | string | **Ambos coexisten** — usar `pacientePerteneceACliente()` |
| `activo` | boolean | Baja lógica |
| `estado` | string | Valor `Fallecido` archiva recordatorios automáticamente (conservar histórico) |
| `foto`, `imageUrl`, `rutaImagen` | string | Portal mapea varios alias |
| `alergias?` | string[] | **034** fuente de verdad alergias (aditivo); UI chips + alerta cruzada |
| `alergiasTexto?` | string | **034** legacy/texto libre; lectura normalizada junto a `alergias` |
| `expediente?` | string | **068** folio de la **mascota**. La carga Excel lo dejó en el dueño; se copia a la mascota. Formato `YY0NNN` (`260115`, siguiente `260116`). Un número ya guardado no se reescribe. Si al editar queda vacío, sigue el fallback `KV-`. |
| `fecha_creacion`, `fechaBaja` | string | |
| `sucursalId` | string | Stamp en altas |

### 3.3 `Katzen/Citas/{citaId}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `cliente_id`, `paciente_id` | string | Obligatorios en formulario |
| `fecha`, `fecha_hora`, `hora` | string | Fechas futuras en alta por defecto; fechas pasadas solo veterinarias (admin operativo) |
| `motivo` | string | Catálogo fijo en `cita-dialog` |
| `estado` | enum | `pendiente`, `confirmada`, `completada`, `cancelada` |
| `veterinario` | string | Nombre display del doctor (legacy + denorm); **obligatorio** en UI |
| `veterinario_id?` | string | **035** UID Auth staff (`Katzen/Usuarios/{uid}`); aditivo |
| `duracion_minutos` | number | Default **30** al agendar; editable por el usuario |
| `motivo_cancelacion` | string | Obligatorio al cancelar; visible en portal |
| `observaciones` | string | |
| `activo` | boolean | Baja lógica (no delete) |
| `fecha_eliminacion` | string | Set en baja |
| `sucursalId` | string | |

**Flujo de estados (admin):** pendiente → confirmada → completada; cancelada disponible; revertir completada → confirmada (solo veterinarias / perfil veterinario).

### 3.4 `Katzen/Historiales_Clinicos/{id}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `paciente_id` | string | |
| `diagnostico_presuntivo`, `manejo_terapeutico`, `receta` | string | Campos clínicos principales |
| `historia_clinica`, `hallazgos`, `estudios_solicitados` | string | Legacy / ampliados |
| `medico_atendio` | string | **Obligatorio** — nombre display del veterinario que atendió |
| `medico_atendio_uid?` | string | **035** UID Auth del médico; aditivo; picker `app-staff-picker` |
| `fecha_registro`, `created_at`, `updated_at` | string | |
| `activo` | boolean | Baja lógica admin |
| `oculto_portal` / `ocultoPortal` | boolean | Oculta en portal y app móvil |

**Eliminar en admin:** `activo: false` + `oculto_portal: true` (preserva datos).

### 3.5 `Katzen/Vacunas/{id}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `idPaciente` / `paciente_id` | string | Query por `idPaciente` |
| `vacuna` / `nombre` | string | Nombre del biológico |
| `dosis`, `fechaAplicacion`, `fechaRegistro` | varios | Duplicados bloqueados por vacuna+fecha |
| `aplicada` | boolean | Marcar aplicada actualiza fecha |
| `veterinario?` | string | Nombre display (legacy + denorm) |
| `veterinario_id?` | string | **035** UID Auth staff; aditivo |
| `recordatorio`, `intervalo`, `proximaAplicacion` | varios | **033 + 052 ola 1:** el recordatorio se crea **solo si el vet confirma** en el diálogo de esquema (`agendarRefuerzo !== false`). |
| `esquemaCodigo?`, `etapaEsquema?`, `intervaloSugeridoDias?`, `intervaloConfirmadoDias?`, `proximaSugerida?`, `esquemaConfirmado?`, `confirmadoPorUid?`, `hintsMostrados?`, `agendarRefuerzo?` | opcionales | **052 ola 1** aditivos; la app móvil los ignora. |
| `activo` | boolean | Baja lógica preferida; `eliminarVacuna` con `remove()` es legacy — no usar |

### 3.6 `Katzen/Recordatorios/{id}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `paciente_id`, `titulo`, `tipo` | string | Tipos: vacuna, **desparasitacion**, cita, medicamento, baño, otro |
| `cliente_id?` | string | Dueño; útil portal/push |
| `fecha_hora_recordatorio` | string | |
| `estado` | string | `pendiente`, `completado`, `cancelado` |
| `prioridad` | string | baja, media, alta, urgente |
| `vacunaId?` / `vacuna_relacionada_id?` | string | **033** enlace a vacuna (opcionales) |
| `origen?` | string | **033** `vacuna_auto`; **053** `desparasitacion_auto` |
| `tipoDesparasitacion?` | string | **053** `interna` \| `externa` \| `ambas` (aditivo) |
| `skipPushOnCreate?` | boolean | **033/052/053** no FCM al write si la fecha está lejos |
| `activo` | boolean | Baja lógica |

### 3.7 `Katzen/Banios/{id}`

| Campo | Tipo | Regla de negocio |
|-------|------|------------------|
| `paciente_id`, `cliente_id` | string | |
| `fecha_banio`, `hora_banio` | string | No duplicar paciente+fecha+hora |
| `tipo_servicio` | enum | baño_básico, baño_completo, corte_pelo, … |
| `estado` | enum | programado, en_proceso, completado, cancelado |
| `peluquero_id` | string | UID staff; conflicto de horario validado |
| `peluquero?` | string | **035** nombre denormalizado al guardar |
| `precio_base`, `precio_total`, `pagado` | number/bool | Cancelar revierte `pagado: false`; **precio_total se captura por registro** (varía; no forzar fijo) |
| `tamano_perro?` | enum | `pequeno` \| `mediano` \| `grande` — **022** (aditivo) |
| `costoEstimado?`, `plantillaCostoId?` | number/string | **022** — default por tamaño + override; enlace a caja/margen. **Regla UI (2026-08-26):** si se captura costo, debe ser **estrictamente menor** que `precio_total` (no guardar si costo ≥ venta). |
| `cajaMovimientoId?` | string | Link a `Caja/Movimientos` (018) |
| `alergias_conocidas?` | string[] | Snapshot; **034** sync hacia `Mascota.alergias` al guardar baño |
| `activo` | boolean | Baja lógica |

### 3.8 `Katzen/Inventario/*`

**Productos:** `codigo_barras` único (interno `KZ-…` o EAN de fábrica — **043**), `stock_actual`, `stock_minimo`, `punto_reorden`, `precio_compra` (costo neto), `precio_venta` (precio al público), `margen_ganancia` %, `iva_aplicable` (flag; **no CFDI**), `tasa_iva?` (aditivo, %; tip. 0 o 16), `categoria` (incluye `vacuna` aditivo **043**), `unidad_medida` (incluye tableta/cápsula/frasco/dosis **043**), `imagen_url?` (Storage `Inventario/Productos/{id}/` **043**), `fecha_caducidad`, `activo`. El QR no se persiste: se genera desde `codigo_barras`. **055 POS demo:** ítems `demo-pos-*` / `soloDemo` son solo preview UI (assets locales); **nunca** se escriben a este nodo ni disparan `registrarSalida`. **064/084:** baños `BACO*` (y EXAM/tarifas similares) importan con `stock_actual=0` a propósito — en POS no se tratan como «sin stock» bloqueante; usar `productoDescuentaInventarioPos` (no `productoSinStock` a ciegas) y no llamar `registrarSalida` al cobrar esas tarifas.

**Regla precio (2026-08-26):** al crear/editar producto, `precio_venta` debe ser **estrictamente mayor** que `precio_compra` (margen positivo). UI: campo margen % recalcula venta = costo × (1 + %). No guardar si costo ≥ venta.

**IVA (control interno, México — modelo 2026-08-31):** **el precio al público incluye IVA**. Costo es neto. Si `iva_aplicable`, `ventaNeta = precio_venta / (1 + tasa/100)`, `iva = venta − neta`, `ganancia = neta − costo`. Default 16%. No es facturación PAC/CFDI. El cobro (POS / caja) usa `precio_venta` tal cual — **no** se suma IVA encima. Defaults sugeridos por categoría: `medicamento` / `vacuna` / `quirurgico` / `diagnostico` → sin IVA / tasa 0 (staff confirma); `alimento` / `accesorio` / `peluqueria` → IVA 16% sugerido. UI muestra desglose IVA + ganancia neta.

**Valuación stock (KPIs — 022):** `invertido_costo = Σ stock × precio_compra`; `valor_precio_venta = Σ stock × precio_venta`; `margen_potencial = venta − costo`. No es COGS FIFO ni utilidad de caja.

**Movimientos:** Transacción RTDB atómica sobre stock. Salida rechazada si stock insuficiente. Tipos: entrada, salida, ajuste, merma, devolucion, transferencia. Link opcional `cajaMovimientoId` / caja↔`movimientoInventarioIds` (022). UI: `app-producto-picker` unificado (**044**) en entrada/salida/ajuste/OC.

**Órdenes de compra:** Estados borrador → enviada → parcial/recibida/cancelada. Recepción dispara entradas de inventario.

**Alertas:** Auto-creadas por stock bajo, punto reorden, caducidad (sin deduplicar en `generarAlertasAutomaticas`).

### 3.8b `Katzen/Caja` y `Katzen/Finanzas` (specs 014 / 018 / 021 / 022)

**Movimientos** (`Katzen/Caja/Movimientos/{id}`): `tipo` ingreso|egreso, `monto`, `metodoPago`, `ivaDeclarado`, `concepto`, `fecha`, opcionales `banioId`, `citaId`, `visitaId` (**032**), `categoria` (ingresos: baño/corte/cirugía/venta/consulta/vacuna/pensión; egresos: publicidad/proveedores/gasolina/operativo/otro — **022 D**), `plantillaCostoId`, `costoAsociado`, `margenEstimado`, `movimientoInventarioIds?`, `activo`.

**Turnos** (`Katzen/Caja/Turnos/{YYYY-MM-DD}` — **071**, aditivo): `abiertaEn`, `fondoInicial` (último corte o 0), `corteId?`. Apertura implícita en el primer ingreso del día. No lo consume la app móvil. Rules: staff write (padre `Caja`) + `.indexOn` laxo.

**Efectivo** (`Katzen/Caja/Efectivo/{id}` — **147**, aditivo): `tipo` retiro|entrada, `monto`, `motivo`, `fecha`, `activo`, autor. Mueve lo que debe haber en caja; no es ingreso ni gasto. Rules: solo administración escribe.

**Descuento** (**147**): campos opcionales `descuento*` en la línea del ticket; `monto` ya viene rebajado.

**Plantillas de costo** (`Katzen/Finanzas/PlantillasCosto/{id}`): `nombre`, `tipoServicio` (`banio|corte|cirugia|consulta|vacuna|pension|otro`), `precioSugeridoCliente?`, `items[]` (producto inventario o gasto libre), `costoTotalEstimado`, `activo`.

**Defaults baño por tamaño** (`Katzen/Finanzas/DefaultsBanioPorTamano` — **022**): por `pequeno` / `mediano` / `grande` / `xl` (aditivo) → `costoDefault`, `precioSugerido?`, `plantillaCostoId?`. Editables en Finanzas; override al registrar baño; `precio_total` = cobro; `costoDefault`/`costoEstimado` = KPI interno (no POS). Si fila 0/ausente → fallback en código (`TARIFAS_BANIO_FALLBACK`).

**Defaults pensión** (`Katzen/Finanzas/DefaultsPensionPorTamano` — **022 B**): `precioDia`, `costoDia?`, `productoComidaId?`, `cantidadComidaPorDia?`.

**Extensibilidad:** hub Finanzas + Inventario + eventos de dominio (baño, historial, pensión, venta) que emiten movimientos económicos — no N dashboards por tipo de servicio.

**Fuera de alcance web:** CFDI/SAT. **022 A–D done** (2026-08-26); E opcional OC→egreso.

### 3.8c `Katzen/Pension` (022 — implementado)

**Estancias** (`Katzen/Pension/Estancias/{id}`): hospedaje mascota; `paciente_id`, fechas ingreso/salida, `tamano_mascota`, `precio_dia` / `precio_total`, costos opcionales, `estado`, `cajaMovimientoId?`, `activo`. Si se informa `costo_dia`, debe ser **estrictamente menor** que `precio_dia` (misma regla margen positivo).

**Defaults** (`Katzen/Finanzas/DefaultsPensionPorTamano`): precio/costo día por tamaño + opt-in comida. Módulo admin `/admin/pension` + `StaffModule` `pension`. No mezclar con Banios.

### 3.8d `Katzen/Visitas/{visitaId}` (spec 032 · hub **045** · UX **046**)

**Nombre de negocio (UI):** “Punto de venta” / “Nueva venta” (ruta `/admin/visitas`). Tres rieles en la misma caja: petshop, consulta, peluquería (**055**). El ticket es comprobante interno; **no** es CFDI (PAC fuera de alcance — 024 / investigación 055).

**Precios en caja (2026-08-30, Luis; taxonomía 093 2026-10-04):** el cajero **no escribe** precios de anaquel. Productos, medicamentos y vacunas entran al ticket con `precio_venta` de inventario. **Servicios de clínica (056/093):** consulta, diagnóstico, procedimiento y honorarios viven en `Katzen/ServiciosClinica` (no stock); domicilio es flag `esDomicilio` (badge en riel Consulta, sin riel nuevo). El riel Consulta los lista y no pide monto si hay precio. **Única excepción editable:** baño/peluquería — tarifa default 022 precargada; no se migra a ServiciosClinica. Consulta genérica pide monto solo si no hay servicio de catálogo ni producto inventario con precio.

Ticket unificado por visita/día: `cliente_id` (en MVP con cliente; walk-in sin cliente → **046**), `paciente_id?`, `fecha`, `estado` (`abierta`|`parcial`|`cerrada`|`cancelada`), `lineas[]` (pueden llevar `banioId` / `productoId` / `cantidad?` / `movimientoInventarioId?` / `servicioClinicaId?` / snapshot `costo?` `precio_venta?` `iva?` `ganancia?` — **056**; el cajero no captura costo), `total`, `pagado`, `saldo`, `cajaMovimientoIds[]`, `atendidoPorUid?` / `atendidoPorNombre?` (**035**), `folio?` (**071** `KV-YYYYMMDD-NNN` al cobrar), `activo`.

**Modelo mental:** Peluquería / citas / inventario = **operación**; Visitas = **cuenta (dinero del dueño)**; Caja = **pago**. No cobrar el mismo baño en caja y en ticket.

Fuente de verdad CxC; `Cliente.saldoPendiente` denormalizado. Admin `/admin/visitas`. Portal: lectura propia.

### 3.8e `Katzen/ServiciosClinica/{id}` (spec **056** + taxonomía **093**)

Tarifa de clínica **sin stock**: `nombre`, `tipo` (`consulta` \| `diagnostico` \| `procedimiento` \| `otro`), `esDomicilio?` (modalidad; ausente/false = clínica), `precio_venta` (al público), `precio_costo?` (neto), `aplicaIva?`, `tasaIva?` (default 16), `activo`, `notas?`. Legacy `tipo: 'domicilio'` → lectura como `esDomicilio: true` + tipo efectivo `consulta`; migración masiva SC-008 = script dry-run `scripts/migrate-servicios-clinica-domicilio.mjs` (apply prod solo Luis). Línea POS: `procedimiento` → categoría `cirugia`; consulta/diagnóstico → `consulta` (sin categoría caja `diagnostico` aún); `otro` → `otro`. Modelo IVA: precio incluye IVA; ganancia = venta neta − costo. Baño **no** vive aquí (Finanzas 022).

### 3.9 Auth y usuarios

**`Katzen/Usuarios/{uid}`** (staff):

- `nombre`, `correo`, `telefono`, `perfil`, `staffRole`, `activo`, `fecha_registro`

**`Katzen/AuthPerfiles/{uid}`**:

- `role`: `staff` | `client` | `dual`
- `roles[]`, `staffRole`, `clienteId`, `activo`, `mustChangePassword`, `email`

**Custom claims** (sincronizados vía `syncMyClaims` / trigger `onAuthPerfilWrite`):

- `role`: `staff` | `client` | `none`
- `staffRole`, `clienteId`, `dualAccess`, `mustChangePassword`

---

## 4. Reglas de negocio implícitas

### 4.0 UX admin — principios (spec **046**)

Prioridad de producto 2026-08-27: el admin debe sentirse **simple, guiado y tipo móvil**, no un ERP denso.

1. **Un trabajo por pantalla:** baño ≠ cobro; cobro = cuenta del día / caja.
2. **“Te falta X primero”:** si falta dueño/mascota/líneas, mensaje claro + CTA (no solo validación roja).
3. **Orden natural:** cliente → paciente (si aplica) → servicio/producto → cuenta del día → pago.
4. **Walk-in petshop:** se puede vender **sin cliente registrado** (`esMostrador` + `cliente_id` sentinel `__mostrador__`); si hay cliente, mejor (historial / CxC / ticket).
5. **Empty states útiles:** qué es la pantalla + 1–2 acciones.
6. **Lenguaje de clínica:** “Cuenta del día”, “Incluir en la cuenta”, “Venta de mostrador”.

Detalle y olas: `specs/046-ux-intuitiva-guiada/`. Hub ticket + grid: `specs/045-visita-hub-pos-grid/`.

### 4.1 Patrones transversales

1. **Baja lógica preferida (técnica):** `activo: false` en lugar de borrar nodos (clientes, mascotas, citas, vacunas, recordatorios, productos). **Confirmado por negocio** para vacunas y baja de cliente (cascada).
   - **UX permanente:** en la UI el usuario solo ve **«Borrar»** (confirmaciones «¿Borrar esta…?»). Nunca «Baja lógica» ni jerga soft-delete. Docs/specs/código sí pueden decir baja lógica.
2. **Campos duales legacy:** Siempre normalizar `idCliente`/`cliente_id`, `idPaciente`/`paciente_id`, `oculto_portal`/`ocultoPortal`.
3. **Stamp de sucursal:** Entidades nuevas reciben `sucursalId` del contexto de sesión (default `principal`). Multi-sucursal: **solo una sucursal hoy**; diseñar pensando en expansión futura.
4. **IDs post-push:** `stampRtdbIdAfterPush` escribe `id` en el nodo tras `push()`.
5. **Portal solo lectura clínica:** RTDB rules bloquean write de clientes en Citas, Historiales, Vacunas, etc.
6. **Staff ≠ Cliente:** Clientes portal viven en `Katzen/Cliente`; staff en `Katzen/Usuarios`. Provision portal nunca crea staff.
7. **Nodos legacy móvil:** `Katzen/Producto`/`Productos` siguen en uso por app móvil — cambios aditivos; migración móvil después.

### 4.2 Clientes

- Alta con UUID explícito (`clientes.service.guardarCliente`).
- **Registro self-service:** landing portal dueños genera cuentas al registrarse como clientes; `/admin` auth es exclusivo para staff (veterinarias).
- Baja lógica **en cascada:** desactiva mascotas, citas, portal (`portalActivo: false`); impide acceso a sistemas. Manual vs automático en implementación — política confirmada.
- Correos inválidos detectados: `n/p`, `n/a`, "no proporcionado", "sin email/correo".
- Un correo no puede tener dos clientes activos con portal (`provisionPortalClient`).

### 4.3 Citas

- Fecha de cita no puede ser pasada en **nueva** cita para roles operativos generales; **excepción confirmada:** veterinarias (perfil admin operativo / veterinario) pueden agendar fechas pasadas.
- **Duración default:** 30 minutos al agendar; el usuario puede modificar la duración si lo prefiere.
- **Un veterinario por cita:** cada cita se asigna a un solo vet; un vet **no puede** tener dos citas solapadas en el mismo horario.
- **Paralelismo por disponibilidad:** si hay 2 o 3 veterinarios disponibles, pueden cubrir más citas en paralelo a la misma hora (una cita por vet).
- **Mismo cliente, misma hora, mascotas distintas:** permitido si hay vets libres — se agenda al vet disponible en el mismo horario.
- **Validación en código:** implementada en `CitasService` + `cita-agenda.util` (spec 003).
- Revertir **completada → confirmada:** permitido para veterinarias / perfil veterinario (admins operativos).
- **Portal:** citas canceladas **visibles** con motivo de cancelación obligatorio; filtro opcional "solo activas" para quien prefiera ocultar canceladas.
- **Portal 074:** el dueño **no agenda**. Ve citas existentes. Futuro: solicitud → `pendiente_validacion` → vet confirma (`CitasSolicitud`, no implementado).
- KPIs priorizan: pendiente > confirmada > completada > cancelada.

### 4.4 Historiales

- Portal filtra `activo !== false` **y** `oculto_portal !== true`.
- `bajaLogicaHistorial` oculta en admin pero **no** en portal; `eliminarHistorial` oculta en ambos.
- **Notas internas (confirmado):** se requieren notas visibles solo para médicos (continuidad entre doctoras), separadas de notas visibles al dueño. Implementación pendiente — ver backlog §12.
- **`medico_atendio`:** obligatorio al registrar historial — siempre solicitar qué veterinario atendió.
- **Archivar vs ocultar portal (confirmado):** `activo: false` = oculto en listas admin, datos preservados; `oculto_portal: true` = oculto al dueño (portal/móvil) pero visible en admin si `activo !== false`; **eliminar** (`eliminarHistorial`) aplica **ambos**; **archivar** (`bajaLogicaHistorial`) solo `activo: false` sin ocultar al dueño.

### 4.5 Vacunas

- Alta/edición: **052 ola 1** abre diálogo «¿Agendar la siguiente dosis?». Sin confirmar o con «No agendar» **no** se crea recordatorio. Con confirmar, **033** sigue creando `origen: vacuna_auto` con la fecha acordada.
- Baja lógica de vacuna → cancela recordatorios pendientes enlazados (`vacunaId`).
- Duplicados de vacuna: mismo paciente + mismo nombre + misma fecha aplicación.
- Mascota en estado **Fallecido:** archivar recordatorios automáticamente (evitar recordatorios al dueño); conservar registros históricos. **052:** el motor no sugiere agenda.
- Anti-duplicado: misma vacuna + misma `fechaAplicacion` por paciente.
- **Política oficial:** baja lógica (`activo: false`); **no** `remove()` — no perder información ante auditoría. Deprecar `eliminarVacuna` con remove.
- **052 olas 1–3 (código):** motor de **sugerencia** (`esquema-vacuna.util.ts`; vet confirma). Rabia MX **anual**. Lepto: 2 + anual. FVRCP post-serie **1 año** editable. Push anti-spam (scheduler D-7/D-0) + PWA portal. Conejo: tipos `mixomatosis` / `rhdv_rhdv2` / `otra_conejo`, intervalo **manual** (no serie EU; hint VEHC-2 granja). Hurón: no combo canino; rabia anual si aplica. Anexo: `specs/052-vacunas-esquemas-push-pwa/PROTOCOLOS.md`.

### 4.6 Recordatorios

- Recordatorios generan **push FCM** vía `onRecordatorioWritePush` (023, codebase fcm). **052 ola 2:** recordatorios `tipo`/`origen` vacuna **no** disparan FCM al write si faltan más de 8 días; `onVacunaPushSchedule` diario 10:00 `America/Mexico_City` avisa en D-7 y D-0 (agrupa dueño + resumen staff). Inbox dueño `Katzen/Notificaciones/{clienteId}`; inbox clínica `Katzen/NotificacionesClinica` (cliente no lee).
- **033:** refuerzo desde vacuna (`origen: vacuna_auto`, `skipPushOnCreate: true`); editable en admin Recordatorios.
- **053 ola 1:** registrar desparasitación abre el mismo patrón que 052 (sugerir intervalo → vet confirma). La siguiente dosis es un recordatorio `tipo: desparasitacion` con `origen: desparasitacion_auto`. Sin nodo RTDB nuevo.
- Mascota en estado **Fallecido:** archivar recordatorios automáticamente (evitar recordatorios al dueño); conservar registros históricos. Scheduler 052 no pushea si Fallecido.

### 4.7 Inventario

- Código de barras único al crear producto.
- Stock actualizado en transacción; movimiento registrado después.
- Salida puede vincularse a `paciente_id`, `historial_clinico_id`, `venta_id` (integración ventas no implementada en web).
- **Mermas y stock negativo (confirmado):** bloquear stock negativo; registrar merma con **motivo obligatorio**; ajuste con **autorización supervisor** si aplica. **Implementado** en `specs/007-politica-mermas-inventario/` (MVP: bloqueo + motivo + gate rol admin/doctor; autorización dual formal = SC futuro).
- **Medicamento controlado:** salida ligada a historial clínico deseada como diseño mejor — feature futura §12.
- **Órdenes de compra** borrador → enviada: autorizan veterinarias (admin operativo).

### 4.8 Portal clientes

- Acceso activo requiere: `portalActivo === true`, `activo !== false`, `authUid` presente.
- **Registro:** clientes se provisionan al registrarse desde landing portal (no solo vía admin).
- **Perfil dual** (staff + cliente, ej. vet con mascota propia): caso real confirmado; requiere UI clara post-login para elegir contexto.
- Contraseña temporal generada en servidor; nunca expuesta al admin.
- `mustChangePassword` redirige a `/portal/perfil?cambiarPassword=1`.
- Staff sin rol client es redirigido a `/admin/inicio` si intenta portal.
- **Desactivar portal (confirmado):** revocación **inmediata** de sesiones activas (`revokeRefreshTokens`) + `disabled: true` en Firebase Auth al desactivar portal — implementado en `specs/006-revocacion-sesiones-portal/`.

### 4.9 Peluquería / baños

- **Baño ≠ SKU Petshop (2026-10-04, Luis):** el servicio de baño/corte **no** se agrega como producto de inventario Petshop para ir descontando stock. Alta operativa = `Katzen/Banios` + tarifas/defaults Finanzas **022**; cobro = riel POS Peluquería (pendientes del día / Nuevo baño). Insumos físicos (shampoo, etc. `categoria: peluqueria`) sí son Petshop y sí pueden bajar anaquel. Prefijos PDV `BACO*` son tarifas de referencia (`productoDescuentaInventarioPos` = false); no borrar en prod — solo ocultar del riel si molestan (L1).
- Baño **cancelado:** puede cancelarse; debe afectar métricas operativas.
- **Ingresos de baños** integran ventas/caja (confirmado): tarjeta, transferencia, efectivo; checkbox IVA declarado/no declarado por pago para control fiscal · link **018** + costos **021** · defaults por tamaño + precio por registro **022**.
- **Handoff cobro (085):** mostrador cobra `precio_total`. **Cola «Por cobrar hoy»** = solo baños **listos del día** aún no cobrados; al vincular ticket/`pagado`/caja **salen de la cola**. Historial y basura se gestionan en Peluquería (filtros / Borrar / Cancelar), no en mostrador. `observaciones` = nota para mostrador. Ver `specs/085-peluqueria-flujo-facil/spec.md` § Ciclo de vida.
- Cancelar revierte `pagado: false` (código actual).
- **Costo por tamaño (022):** defaults configurables pequeño/mediano/grande/**xl**; ajustables al registrar; `precio_total` siempre por registro (sugerencia opcional).
- **Costo/margen = KPIs internos (2026-10-18):** `costoEstimado` y margen bruto **no** se cobran en POS/mostrador; el cobro es `precio_total`. Sirven para dashboard de ganancia (ingresos − costos).
- **Costo vs venta (2026-08-26):** al crear/editar baño, `costoEstimado` (si se informa) debe ser **estrictamente menor** que `precio_total`. Si costo ≥ venta → no guardar; mensaje en formulario («El costo debe ser menor que el precio de venta»). Datos legacy con costo=venta siguen leyéndose en KPIs con margen 0. Margen % opcional en UI recalcula `precio_total` desde costo.
- **Alergias (034):** fuente de verdad en `Mascota.alergias`; baño muestra alerta + editor y al guardar sincroniza a la mascota; `alergias_conocidas` queda como snapshot.

### 4.9b Precios, márgenes e IVA (global admin)

- **Regla:** `precioVenta > costo` en formularios con ambos campos (productos, baños si hay costo, pensión si hay `costo_dia`).
- **Margen %:** util compartido `precio-margen.util.ts` — venta = costo × (1 + margen/100); también se muestra margen derivado al editar venta.
- **IVA:** modelo único — **precio al público incluye IVA**; costo neto; `ganancia = venta neta − costo`. Checkbox «Aplicar IVA» (default 16% MX). Sin CFDI/PAC. Util `desglosarPrecioIvaIncluido` en `precio-margen.util.ts`. Defaults por categoría de producto en §3.8. Servicios de clínica: `precio_costo` + `aplicaIva` + `tasaIva`. Baño 022: ganancia bruta venta − costo (sin checkbox IVA).

### 4.10 Landing / contactos

- Formulario escribe en `Katzen/ContactosWeb` con validación en rules (longitudes, email regex, `origen: landing`).
- Staff marca `leido` desde admin; create público sin auth.
- **Tareas automáticas** (saludo, seguimiento): no implementadas; considerar en futuro.
- **Visión KPIs/SLA:** centralizar data de inventario, finanzas, pacientes, clientes y trabajadores; finanzas de publicidad; integración WhatsApp/agendas (contacto FB/WhatsApp) — sin SLA numérico definido aún.

---

## 5. Roles y permisos

### 5.0 Matriz de perfiles (política 012 — 2026-08-26)

| Perfil | Superficie | Auth / claims | Notas de negocio |
|--------|------------|---------------|------------------|
| **Dueña operativa / doctora** | Admin (`/admin`) | staff, `staffRole: doctor` (u admin) | Las doctoras **hacen todo** y son dueñas operativas. Acceso admin completo (011). |
| **Staff** | Admin | `role: staff`, `staffRole` | administrador, doctor, recepcionista, peluquero — identidad; acceso operativo unificado. |
| **Cliente portal** | Portal (`/portal`) | `role: client`, `clienteId` | Dueños externos de mascotas. **No** son staff. |
| **Dual** | Admin + Portal | `role: dual` / `roles: [staff,client]` + `clienteId` → claim `dualAccess` | Staff que también es dueño (ej. doctora con sus mascotas). Selector post-login `/auth/contexto`. |
| **Super admin / dueño sistema** | Admin | `staffRole: super_admin` (alias `dueno`) | Perfil desarrollador / dueño del sistema; acceso `*`. Distinto de “dueña operativa” (doctora). |

**Separación:** `Katzen/Usuarios` = personal staff · `Katzen/Cliente` = dueños · portal puro ≠ staff · dual = misma Auth UID en ambos.

### 5.1 Matriz staff → módulos admin

Definida en `src/app/core/config/staff-role.config.ts`.

**Política 011 (2026-08-26, confirmada Luis):** los roles staff **existen** (identidad/organización: doctor, recepcionista, peluquero, administrador, etc.), pero **cualquier staff** (excepto portal cliente) tiene **acceso admin completo** a módulos operativos. Solo el portal dueño queda restringido a su acceso de cliente.

| Rol | Módulos |
|-----|---------|
| **administrador** / **admin** | Todos (`*`) |
| **doctor** | Todos (`*`) — dueña operativa típica |
| **recepcionista** | Todos (`*`) |
| **peluquero** | Todos (`*`) |
| **super_admin** / **dueño** | Todos (`*`) — perfil desarrollador / dueño del sistema |

**Rol super admin / dueño (012):** mapeado en `staff-role.config.ts` y Functions (`mapUsuarioPerfilToStaffRole`, `isCallerAdmin`). Provision UI permite elegir `super_admin`.

**Guards:**

- `AuthGuard` — sesión Firebase en `/admin/*` (dual sin client-only logout forzado)
- `StaffRoleGuard` — módulo según `data.staffModule` (con política 011, todos los staff pasan)
- `PortalAuthGuard` — sesión client + sync claims (dual sin bucle)
- `PortalGuestGuard` — login portal sin sesión
- `/auth/contexto` — selector Admin vs Portal para dual (fuera de AuthGuard/PortalAuthGuard)

### 5.2 RTDB vs UI

Write operativo RTDB: **cualquier staff** (`auth.token.role != 'client'`). No se discrimina por `staffRole` en citas, historiales, inventario, vacunas, etc. (política 011; revierte granularidad 008).  
Excepción: `AuthPerfiles` y `Usuarios` write solo **administrador** (provision staff). `PortalProvisionLog` write solo Functions.

### 5.3 Portal vs staff

| Acción | Staff | Cliente portal |
|--------|-------|----------------|
| Leer propio cliente | Sí (todos) | Solo su `clienteId` si portal activo |
| Leer mascotas | Todas | Solo `idCliente == clienteId`, activas |
| Leer citas/vacunas/historial | Todas | Solo de sus mascotas; historial sin `oculto_portal` |
| Escribir datos clínicos | Sí | No |
| Marcar notificación leída | Sí | Solo `leida: true` en sus notificaciones |
| Provision portal / staff | Admin vía Functions | No |

### 5.4 Cloud Functions (solo admin unless noted)

| Callable | Quién | Acción |
|----------|-------|--------|
| `syncMyClaims` | Autenticado | Sincroniza claims desde AuthPerfiles |
| `provisionStaffUser` | Admin | Crea Auth + Usuarios + AuthPerfiles |
| `updateStaffUser` | Admin | Actualiza staff + Auth + claims; baja lógica tolera `auth/user-not-found` (**088**) |
| `provisionPortalClient` | Staff clínica | Activa portal + email bienvenida (alta cliente / Usuarios / **ficha cliente 047**) |
| `registerPortalOwner` | Público (rate-limit) | Self-registro landing: Cliente + Auth + email (exige Resend); **047 ola 2:** auto-vínculo si correo ya existe; **ola 3:** teléfono MX → sugerencia + confirmación (no auto-vínculo) |
| `linkStaffPortalCliente` | Admin | Vincula Cliente a staff (dual) |
| `deactivatePortalClient` | Admin | Desactiva portal |
| `resendPortalClientAccess` | Admin | Nueva contraseña temporal |
| `clearMustChangePassword` | Cliente autenticado | Tras cambio de contraseña |

---

## 6. Flujos principales

### 6.1 Alta de cliente y mascota (admin)

```mermaid
flowchart LR
    A[Recepcionista / Doctor] --> B[Clientes CRUD]
    B --> C[Katzen/Cliente UUID]
    C --> P{¿Correo válido?}
    P -->|Sí| Q[provisionPortalClient + email]
    P -->|No| R[Solo ficha clínica]
    A --> D[Pacientes-admin / Expediente]
    D --> E[Katzen/Mascota push]
    E --> F[Log_Paciente opcional]
```

Self-registro landing: callable `registerPortalOwner` → Cliente + Auth + correo (spec 013). **047:** si el correo ya está en una ficha clínica sin portal, auto-vincula; si el match es por teléfono, pide confirmación (mascota opcional para desambiguar).

### 6.2 Ciclo de cita

```mermaid
flowchart TD
    A[Crear cita] --> B{Validación fecha futura}
    B -->|OK o vet admin operativo| C[Asignar veterinario + duración default 30 min]
    C --> D{¿Vet libre en slot?}
    D -->|No| X[Rechazar solapamiento]
    D -->|Sí| E[Guardar Katzen/Citas activo true]
    E --> F[Estado pendiente]
    F --> G[Confirmar]
    G --> H[Completar]
    H -->|Revertir vet admin| G
    F --> I[Cancelar con motivo obligatorio]
    E --> J[registrarCita en Log_Paciente]
```

> **Nota:** validación de solapamiento por veterinario y campo `duracion_minutos` — implementado en `specs/003-validacion-agenda-citas/`.

### 6.3 Provision portal cliente

```mermaid
flowchart TD
    A[Admin Usuarios tab Pendientes] --> B[provisionPortalClient]
    B --> C{Cliente activo y correo válido?}
    C -->|No| X[Error failed-precondition]
    C -->|Sí| D[Crear/actualizar Auth]
    D --> E[AuthPerfiles role client]
    E --> F[Cliente portalActivo true]
    F --> G[syncClaimsForUid]
    G --> H[Email Resend con password]
    H --> I[PortalProvisionLog]
```

### 6.4 Movimiento de inventario

```mermaid
flowchart TD
    A[Entrada / Salida / Ajuste] --> B[Transaction stock_actual]
    B --> C{Stock suficiente? salida}
    C -->|No| X[Error]
    C -->|Sí| D[Push Movimientos]
    D --> E[verificarYCrearAlertas]
```

### 6.5 Login portal / dual

1. Auth email/password → `syncMyClaims`
2. Si dual (`staff` + `client`) → `/auth/contexto` (elegir Admin o Portal)
3. Si solo `hasClientAccess` y cliente portal activo → `/portal/mascotas`
4. Si solo staff → `/admin/inicio`
5. Si `mustChangePassword` → `/portal/perfil`

**Vínculo dual (admin):** callable `linkStaffPortalCliente` desde Personal staff → asocia `clienteId` sin crear Auth nuevo.

---

## 7. Separación admin / portal / landing

| Aspecto | Admin | Portal | Landing |
|---------|-------|--------|---------|
| Layout | `AdminMainLayoutComponent` | `PortalLayoutComponent` | `LandingComponent` |
| Login | `/admin/login` | `/portal/login` | N/A (contacto anónimo) |
| Auth service | `AuthService` + guards staff | `PortalAuthService` + `PortalSessionService` | Ninguno |
| Datos | Lectura/escritura RTDB staff | Lectura RTDB filtrada por clienteId | Solo write ContactosWeb |
| UI pattern | `admin-page`, KPIs, tablas MDC | Mobile-first, secciones por mascota | Marketing estático |
| Módulos | 12 módulos lazy-loaded | mascotas, detalle, vacunas/citas/historial, notificaciones, perfil | contacto, privacidad |

---

## 8. Referencias de código clave

| Tema | Archivo |
|------|---------|
| Rutas globales | `src/app/app-routing.module.ts` |
| Rutas portal | `src/app/portal/portal-routing.module.ts` |
| Roles staff | `src/app/core/config/staff-role.config.ts` |
| Resolución auth | `src/app/core/services/auth-profile.service.ts` |
| Reglas RTDB | `database.rules.json` |
| Cloud Functions | `functions/src/index.ts`, `functions/src/portal-mail.ts` |
| Modelos core | `src/app/core/models.ts` |
| Inventario modelos | `src/app/shared/inventario.models.ts` |
| Baños modelo | `src/app/shared/banio.model.ts` |
| Mapper portal | `src/app/portal/utils/portal-mapper.util.ts` |
| Util cliente↔paciente | `src/app/core/utils/paciente-cliente.util.ts` |
| Validaciones | `src/app/shared/validation.service.ts` |
| Sucursal | `src/app/core/services/sucursal-context.service.ts` |
| Servicios CRUD | `src/app/{clientes,pacientes,citas,historiales,vacunas,recordatorios,banios,inventario,usuarios}/*.service.ts` |
| Portal data | `src/app/portal/services/portal-data.service.ts` |
| Spec portal usuarios | `specs/002-portal-clientes-usuarios/spec.md` |
| Baseline módulos | `specs/001-baseline/spec.md` |
| Auditoría técnica | `specs/AUDIT-CODE.md` |
| Constitución | `specs/memory/constitution.md` |
| Guardrails agentes | `specs/memory/agent-guardrails.md` |
| Mapa módulos | `specs/memory/module-map.md` |

---

## 9. Deuda técnica / ambigüedades detectadas

1. ~~**Permisos RTDB granulares:**~~ **Supersedido 011** — negocio unificó acceso admin para todo staff; UI y RTDB alineados (`role != 'client'` operativo). Provision Usuarios/AuthPerfiles sigue admin-only.
2. **Eliminación vacunas:** coexisten `remove()` y baja lógica — negocio confirmó baja lógica; deprecar `remove()`.
3. **Baños:** `eliminarBanio` hace remove físico vs baja lógica disponible.
4. **Inventario vs ventas/caja:** nodos `Venta` en rules sin integración web; ingresos baños deben integrarse (confirmado negocio).
5. **Multi-sucursal:** infraestructura (`sucursalId`, filtro KPIs) pero solo una sucursal en `environment` — diseño futuro confirmado.
6. **Dual access:** perfil `dual` — UI post-login + vincular staff↔cliente en `specs/012-perfiles-dual-y-duenas/`.
7. ~~**Notificaciones push:** recordatorios deben generar push Firebase — sin bridge en Functions web.~~ **Resuelto** — `specs/023-push-fcm-recordatorios/` (`onRecordatorioWritePush`, codebase `functions-fcm`, `FcmTokens`); esquemas vacunas/desparasitación en 052/053.
8. ~~**Notas internas historial:** requeridas por negocio; modelo de datos no existe aún.~~ **Resuelto** — MVP `specs/010-notas-internas-historial/` (campo aditivo `notas_internas`) + aislamiento staff-only `specs/016-notas-internas-aislamiento/` (nodo `Historiales_Notas_Internas`).
9. ~~**Validación agenda por veterinario:**~~ **Resuelto** — `specs/003-validacion-agenda-citas/` (1 vet/cita, sin solapamiento, duración default 30 min).
10. ~~**Revocación sesiones portal (parcial):**~~ **Resuelto** en `specs/006-revocacion-sesiones-portal/` — `deactivatePortalClient` aplica `disabled: true` + `revokeRefreshTokens(uid)`; pendiente deploy Functions.
11. ~~**Rol super admin / dueño:**~~ **Mínimo en 012** — config + Functions + opción UI; uso operativo de dueñas = doctoras.
12. ~~**`medico_atendio` obligatorio:**~~ **Resuelto** — validación `Validators.required` en `historial-dialog.component.ts` (campo `medico_atendio` del formulario).
13. ~~**Política mermas inventario:**~~ **Resuelto (MVP)** — `specs/007-politica-mermas-inventario/` (bloqueo negativo, motivo, gate supervisor ligero).
14. ~~**Motivo cancelación / fechas pasadas / revert citas:**~~ **Resuelto** — spec 003 (decisiones #3–#5).

---

## 10. Glosario

| Término | Significado |
|---------|-------------|
| Staff / personal staff | Empleado clínica con acceso admin (`Katzen/Usuarios`) |
| Cliente / dueño portal | Dueño de mascota en `Katzen/Cliente` con acceso `/portal` |
| Dueña operativa | Doctora con acceso total operativo (negocio) |
| Dual | Misma Auth: staff + portal (`dualAccess`) |
| Super admin | Dueño/desarrollador del sistema (`super_admin`) |
| Paciente / Mascota | Animal atendido en `Katzen/Mascota` |
| Portal activo | Cliente con Auth + `portalActivo: true` |
| Baja lógica | `activo: false`, datos preservados |
| Claims | Custom JWT claims Firebase Auth |

---

## 11. Decisiones de negocio confirmadas

> Respuestas de **Luis Alfonso Niño Martínez** (2026-08-25). Estado: **confirmado** | **pendiente** | **propuesto** (recomendación técnica sin confirmación explícita).

### Citas

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 1 | Dos citas mismo día/hora, mascotas distintas, mismo cliente | **Permitido** si hay perfiles de veterinarios y hay uno libre — se agenda al vet disponible al mismo tiempo | Confirmado |
| 2 | Solapamiento por veterinario | **Un veterinario por cita** — un vet no puede tener dos citas a la misma hora. Si hay 2–3 vets disponibles, citas en paralelo (una por vet). Duración default **30 min** al agendar; editable por el usuario | Confirmado |
| 3 | Revertir completada → confirmada | Permitido para **veterinarias / perfil veterinario** (admins operativos) | Confirmado |
| 4 | Citas canceladas en portal | **Visibles** con motivo de cancelación obligatorio; filtro opcional "solo activas" | Confirmado |
| 5 | Agendar fechas pasadas | Solo **veterinarias** (perfil admin operativo) | Confirmado |

### Historial clínico

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 6 | Archivar admin (`activo: false`) vs oculto portal (`oculto_portal: true`) | **Confirmada propuesta técnica:** `activo: false` = oculto en listas admin, datos preservados; `oculto_portal: true` = oculto al dueño (portal/móvil) pero visible en admin si `activo !== false`; **eliminar** (`eliminarHistorial`) aplica **ambos**; **archivar** (`bajaLogicaHistorial`) solo `activo: false`. **Además:** crear perfil **dueño / super admin** para desarrolladores (super admin del sistema) | Confirmado |
| 7 | Notas internas (no visibles al dueño) | **Sí necesarias** — notas solo médicos para continuidad entre doctoras; notas separadas visibles al dueño | Confirmado |
| 8 | Campo `medico_atendio` obligatorio | **Sí** — siempre solicitar qué veterinario atendió (obligatorio) | Confirmado |

### Vacunas y recordatorios

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 9 | Eliminación vacunas | **Baja lógica** preferida; **no** `remove()` — no perder información | Confirmado |
| 10 | Recordatorios → push notification | **Sí** — Firebase push notification | Confirmado · 023 |
| 11 | Mascota Fallecido | Archivar recordatorios automáticamente (evitar recordar a dueños); conservar registros históricos | Confirmado · 017 |
| 11b | Vacuna → recordatorio refuerzo | Auto-crear pendiente con `proximaAplicacion` / intervalo; cancelar al borrar vacuna | Confirmado · **033** |
| 11c | Alergias cruzadas mascota | Fuente de verdad en `Mascota.alergias`; alerta en historial/baño/vacuna/visita; portal lectura; sin hard-block | Confirmado · **034** |
| 11d | Staff UID por acto clínico | Guardar UID Auth + nombre denorm en citas/historiales/vacunas/baños/visitas; legacy solo nombre sigue legible | Confirmado · **035** |
| 11e | Esquemas vacunación + push/PWA | Defaults sugeridos por especie (perro/gato; conejo tipos + hurón hint); vet confirma siempre; rabia anual MX; push cerca de la fecha; PWA portal | Confirmado · **052** done (código; deploy scheduler pendiente) |
| 11f | Desparasitación esquema + recordatorio | Espejo 052 ligado a Recordatorios (interna/externa/ambas); vet confirma; sin nodo nuevo ola 1 | Confirmado (cierre operable) · **053** ola 1 |

### Inventario

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 12 | Mermas con stock negativo | **Sí** — bloquear stock negativo; registrar merma con motivo obligatorio; ajuste con autorización supervisor si aplica | Confirmado |
| 13 | Salida ligada a historial (medicamento controlado) | **Sí desea diseño mejor** — feature futura | Confirmado (futuro) |
| 14 | Órdenes compra borrador → enviada | Autorizan **veterinarias** (admin operativo) | Confirmado |
| 15 | Legacy `Producto`/`Productos` | App **móvil los usa** — cambios aditivos; mejorar web sin romper móvil; migración móvil después | Confirmado |

### Portal y auth

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 16 | Registro self-service | Landing portal dueños: generar cuentas al registrarse como clientes. `/admin` auth para staff (veterinarias). Portal también provisionado al registrarse | Confirmado |
| 17 | Perfil dual (staff + cliente) | **Caso real** (ej. vet con mascota propia) — UI post-login + vincular en 012 | Confirmado · `specs/012-perfiles-dual-y-duenas/` |
| 18 | Desactivar portal revoca sesiones | **Sí** — revocación inmediata de sesiones activas + `disabled: true` en Firebase Auth al desactivar portal | Confirmado |

### Peluquería / finanzas

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 19 | Baño cancelado | Puede cancelarse; debe afectar métricas; sistema debe llevar finanzas (baños, medicina, etc.) con balances mensuales — **roadmap** · P&L día/mes en **021** | Confirmado (parcial 021) |
| 20 | Ingresos baños → ventas/caja | **Sí** — tarjeta, transferencia, efectivo; checkbox IVA declarado/no declarado por pago para control fiscal · link baño→caja **018** + categoría/margen **021** + defaults tamaño/precio por registro **022** | Confirmado |

### Clientes

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 21 | Multi-sucursal | Solo **una sucursal** ahora; considerar en diseño futuro | Confirmado |
| 22 | Baja cliente | Cascada baja lógica de todo (mascotas, citas, portal); impedir acceso a sistemas | Confirmado |

### Landing

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 23 | ContactosWeb tareas automáticas | **No aún** — considerar futuro (saludo, seguimiento) | Confirmado (futuro) |
| 24 | SLA / KPIs | Sin SLA numérico. Visión: centralizar data inventario/finanzas/pacientes/clientes/trabajadores; finanzas publicidad; integración WhatsApp/agendas (FB/WhatsApp contacto) | Confirmado (visión) |

### Acceso staff (política unificada)

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 25 | Acceso admin por rol staff | Roles staff **sí existen** (identidad). **Todo staff** (no portal client) tiene acceso admin operativo (inventario, citas, historiales, pacientes, etc.). Solo portal dueño restringido. Usuarios/AuthPerfiles write: solo administrador | Confirmado 2026-08-26 · `specs/011-staff-acceso-admin-unificado/` |
| 26 | Dueñas operativas | Las **doctoras** son dueñas operativas (hacen todo). `super_admin` = dueño/desarrollador del sistema (distinto) | Confirmado 2026-08-26 · `specs/012-perfiles-dual-y-duenas/` |

---

## 12. Backlog de dominio derivado

Features futuras derivadas de las decisiones de negocio. Sin fechas — priorizar en specs cuando corresponda.

| Feature | Origen | Notas |
|---------|--------|-------|
| **Resend / correos portal** | Provision / registro | **Activado 2026-08-26** (spec **038**). Pendiente: dominio propio + `PORTAL_FROM_EMAIL` (Fase B). Fuente: `038/notas-resend.md` — no re-diferir |
| **Módulo finanzas / caja** | #19, #20 | **018/021/022 A–D done** — `specs/022-automatizacion-costos-dashboard/` (E opcional) |
| **Pensión / alojamiento** | ops | `/admin/pension` — **022 done** (defaults + comida opt-in) |
| **Push notifications Firebase** | #10 | Bridge recordatorios → FCM; posible extensión a citas y portal |
| **Notas internas historial** | #7 | Campo(s) solo staff; separados de notas visibles al dueño |
| **Medicamentos controlados** | #13 | Salida inventario obligatoriamente ligada a historial clínico |
| ~~**Validación agenda por veterinario**~~ | #2 | **Hecho** — `specs/003-validacion-agenda-citas/` |
| ~~**Duración citas configurable**~~ | #2 | **Hecho** — `duracion_minutos` default 30 |
| **Rol super admin / dueño** | #6 | **Hecho (mínimo 012)** — `staff-role.config` + Functions + UI |
| ~~**UI perfil dual post-login**~~ | #17 | **Hecho** — `specs/012-perfiles-dual-y-duenas/` |
| **Registro self-service portal** | #16 | Landing → Auth + Cliente + provision automático |
| ~~**Revocación sesiones al desactivar portal**~~ | #18 | **Hecho** — `specs/006-revocacion-sesiones-portal/` (`revokeRefreshTokens`); pendiente deploy Functions |
| **Cascada baja lógica cliente** | #22 | Automatizar mascotas, citas futuras, portal |
| **Archivo automático recordatorios (Fallecido)** | #11 | Trigger al cambiar `estado` mascota |
| **Filtro citas portal "solo activas"** | #4 | UX portal citas canceladas |
| ~~**Motivo cancelación citas**~~ | #4 | **Hecho** — obligatorio admin + visible portal (003) |
| **ContactosWeb automatización** | #23 | Saludo, seguimiento, tareas |
| **Integración WhatsApp / agendas** | #24 | Contacto FB/WhatsApp; sync agendas |
| **Dashboard KPIs centralizado** | #24 | Inventario, finanzas, pacientes, clientes, trabajadores, publicidad |
| **Migración nodos legacy inventario** | #15 | Coordinar con app móvil post-mejoras web |
| **Multi-sucursal** | #21 | Cuando crezca operación |
| ~~**Política mermas inventario**~~ | #12 | **Hecho (MVP)** — `specs/007-politica-mermas-inventario/`; autorización dual formal pendiente |
| ~~**Vacuna → recordatorio auto**~~ | #11b | **Hecho** — `specs/033-vacuna-recordatorio-auto/` |
| ~~**Alergias cruzadas mascota**~~ | ops / 031 | **Hecho** — `specs/034-alergias-cruzadas-mascota/` (Mascota.alergias + alertas + portal read) |
| ~~**Staff UID por acto clínico**~~ | ops | **Hecho** — `specs/035-staff-uid-acto/` (picker + UID + nombre denorm en citas/historiales/vacunas/baños/visitas) |
| **Cuenta del día (hub ticket)** | ops / CxC | **045** in_progress — pendientes baño + venta producto + grid catálogo |
| **UX intuitiva guiada** | UX | **046** draft — “te falta X”, walk-in, empty states, sensación móvil |
| ~~**Esquemas de vacunación + PWA**~~ | ops / 033 / 023 | **052 done** (código olas 1–3). Deploy scheduler FCM pendiente autorización Luis. |
| **Desparasitación (ola 2)** | ops / 053 | Listado/filtro + línea de ticket. Ola 1 hecha. |
| **Cierre operable** | producto | `specs/054-cierre-sistema/CIERRE.md` — P1: 047 teléfono **código listo** (deploy Luis), QA 048–050, Resend DNS (Luis) |

**Referencias:** `specs/ROADMAP.md` (fases futuras) · crear specs `specs/NNN-*` antes de implementar cada ítem.
