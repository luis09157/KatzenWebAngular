# Extractor Eleventa (Firebird 2.5) — spec 064

**PDV** = Punto De Venta = el programa de caja **eleventa** de Windows (archivo `PDVDATA.FDB`).

## Reglas

- Trabajar solo con una **copia**. Nunca el `.FDB` que eleventa tiene abierto.
- Firebird **2.5** (ODS 10). Firebird 3/4/5 **no** abre este archivo sin backup/restore.
- No exportar `FACTURACION_CERTIFICADOS`, CSD, FIEL, `.cer`, `.key`.
- Salidas a `tmp/pdv-eleventa/` y `scripts/pdv-eleventa/out/` (gitignored).
- Emulador: `PDV_RTDB_WRITE=1 npm run pdv:import-emulator` (nunca katzen-a0e3e).
- Producción **solo** con OK de Luis: `PDV_RTDB_TARGET=prod PDV_CONFIRM_PROD=LUIS node scripts/pdv-eleventa/import-prod.mjs`
- Dry-run de mapeo IVA (sin RTDB): `node scripts/pdv-eleventa/import-emulator.mjs`

### Namespace del emulador

`import-emulator.mjs` escribe por defecto en el namespace **`katzen-a0e3e-default-rtdb`** del emulador local (`127.0.0.1:9000`). Es el mismo que lee `ng serve` con `useRtdbEmulator: true` (`environment.ts` → `databaseURL` de `katzen-a0e3e-default-rtdb` + `useEmulator`), y el que arranca `npm run emulators` (proyecto de `.firebaserc`). Así lo importado aparece en `/admin/inventario` local sin configurar nada más.

| Variable | Default | Uso |
|---|---|---|
| `PDV_RTDB_NAMESPACE` | `katzen-a0e3e-default-rtdb` | Override para importar a un namespace aislado, p. ej. `PDV_RTDB_NAMESPACE=demo-katzen-pdv PDV_RTDB_WRITE=1 npm run pdv:import-emulator`. Solo `[a-z0-9-]`. |
| `FIREBASE_DATABASE_EMULATOR_HOST` | `127.0.0.1:9000` | Host del emulador. **Debe** ser local (`127.0.0.1`, `localhost`, `0.0.0.0`, `[::1]`); cualquier otro valor aborta (exit 1). |
| `GCLOUD_PROJECT` | `demo-katzen-pdv` | Solo id de app para firebase-admin; **no** define el namespace. Si contiene `katzen-a0e3e` aborta. |

El nombre del namespace **no** es un indicador de producción: los datos van al host del emulador. El guard anti-prod exige host local, aborta con `PDV_RTDB_TARGET=prod`, con `GOOGLE_CLOUD_PROJECT`/`GCLOUD_PROJECT` de prod, y solo escribe bajo `Katzen/Inventario/*` y `Katzen/ServiciosClinica` (deny-list `Katzen/Producto*`).

## Mac (Docker)

```bash
# 1) Cerrar eleventa si la copia viene de la clínica (archivo en uso = corrupto).
# 2) Origen típico de Luis:
#    /Users/luisnino/Downloads/PDVDATA.FDB
bash scripts/pdv-eleventa/extract.sh
```

Este FDB es **ODS 10.1 / Windows 32-bit**. Firebird **64-bit** (incl. `jacobalberty/firebird:2.5-ss`) **no** lo abre (`is not a valid database`). El script usa **Firebird 2.5 Classic i386** (imagen local `katzenvet/firebird-2.5-i386:local`).

En este Mac no hace falta Docker Desktop. Ya quedó Colima:

```bash
export DOCKER_HOST="unix://${HOME}/.colima/docker.sock"
# si la VM no está: colima start --arch x86_64 --vm-type=qemu
bash scripts/pdv-eleventa/extract.sh
node scripts/pdv-eleventa/import-emulator.mjs   # reportes CSV + payload; no escribe RTDB
# Emulador (nunca katzen-a0e3e):
# Java 21 (firebase-tools 15+). Sin sudo:
#   export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
# npm run emulators            # auth + database, namespace katzen-a0e3e-default-rtdb (el de ng serve)
# PDV_RTDB_WRITE=1 npm run pdv:import-emulator
# Namespace aislado (no lo ve ng serve): PDV_RTDB_NAMESPACE=demo-katzen-pdv PDV_RTDB_WRITE=1 npm run pdv:import-emulator
```

Reportes (gitignored, `tmp/pdv-eleventa/`):

- `reporte-impacto-iva.csv` — precio eleventa vs web +16%
- `reporte-exclusiones-pos.csv` — uso interno / `UI*` / `MI*` (no caja)
- `reporte-stock-cero.csv` — negativos y servicios
- `reporte-costo-ge-vendible.csv` — costo ≥ precio que sí se venden


Si no hay Docker: el script sale **2**. **No detener** el resto del pipeline: `npm run test:ci` (antes `test:064`) cubre IVA + clasificación con samples.

## Windows (PC de la clínica)

1. Cerrar eleventa (nadie cobrando).
2. Copiar `PDVDATA.FDB` a `C:\temp\katzen-pdv\PDVDATA.FDB` (no trabajar sobre el original).
3. Instalar **Firebird 2.5 SuperServer** (no 3+).
4. Abrir `isql` (usuario típico Eleventa: `SYSDBA` / `masterkey`):

```
CONNECT "C:\temp\katzen-pdv\PDVDATA.FDB" USER SYSDBA PASSWORD masterkey;
INPUT C:\ruta\al\repo\scripts\pdv-eleventa\queries.sql;
```

O IBExpert → misma copia → `SHOW TABLE PRODUCTOS` + `COUNT(*)`.

5. Guardar la salida en `scripts/pdv-eleventa/out/isql-out.txt` (no commitear si trae nombres de clientes).
6. Gate: `COUNT(*)` de cada tabla = filas exportadas a JSON.

## Credenciales

Documentación pública Eleventa: `SYSDBA` / `masterkey`. Si la clínica las cambió, Luis las indica; no adivinar ni pegar secretos en git.

## Poner al día las existencias (día del corte y ensayos)

`import-prod.mjs` **no se vuelve a correr**: reescribe precios, nombres y categorías. Para el corte:

```bash
PDV_FDB_SRC=/ruta/copia-nueva.FDB bash scripts/pdv-eleventa/extract.sh   # falla si no hay copia nueva
npm run pdv:existencias                 # compara y deja tmp/pdv-eleventa/existencias-*.csv; no escribe
npm run pdv:existencias -- --aplicar    # escribe (emulador por defecto)
npm run pdv:existencias -- --deshacer=tmp/pdv-eleventa/existencias-aplicadas-….json
```

Producción (solo con OK de Luis): leer pide `CONFIRM_PROD=katzen-a0e3e PDV_RTDB_TARGET=prod`; escribir, además `PDV_CONFIRM_PROD=LUIS`.

- Solo cambia `stock_actual` (y `updated_at`) y deja un movimiento por producto. Nunca precios ni altas.
- En Eleventa `DINVENTARIO = -1` es «no lleva inventario» (servicios y piezas sueltas), **no** un faltante: no se toca.
- Se niega si la última venta de la copia tiene más de 72 horas o si faltan más del 10% de los productos.
- Lo que ya se vendió o recibió en la web queda aparte para revisarlo; `--incluir-con-movimientos` lo incluye.

Pruebas: `npm run test:pdv-existencias`.

## Precios iguales a Eleventa (Luis, 2026-12-23)

La importación del 2026-09-01 sumó 16%. `npm run pdv:precios` (mismas opciones y permisos que arriba) deja el
precio de Eleventa tal cual en productos y servicios. Solo cambia lo que sigue con el precio importado: lo editado
a mano sale en `precios-cambiados-a-mano.csv`. Compara con `import-payload.json`: no volver a correr
`import-emulator.mjs` con la copia nueva antes de esto, porque lo reescribe.

## Freeze (cutover)

Un día (o unas horas) **se deja de cobrar en eleventa**, se copia el FDB, se importa el stock de ese momento, y **desde ahí solo se cobra en la web**. No doble captura (cobrar en los dos = stock descuadrado).

## Traspaso completo (`pdv:migrar`)

Trae productos, existencias, costos, servicios, insumos, paquetes y tarifas de baño en una sola escritura.
Compara por defecto; `--aplicar` escribe y `--deshacer=archivo` regresa todo. Se puede correr otra vez con una copia más nueva.

### Reglas

1. El precio es el de Eleventa, sin sumar 16%. Lo que administración puso a mano en la web se respeta y se avisa.
2. Consultorio y corte de uñas van a **Servicios** con su costo. Domicilio, cremación, corte de uñas, aplicación de medicamento y extra de cirugía quedan en precio 0: la caja pide el monto.
3. Baños van a la tabla de Peluquería. Pensión ya tiene sus tarifas.
4. Pruebas SNAP: servicio que se cobra y, aparte, un kit que se cuenta y no se vende. Vender la prueba **no** descuenta el kit.
5. `MI`/`MT` y Uso interno son insumos: se cuentan y no salen en Cobrar (`visiblePos: false`).
6. Equipo (`UI`) va a Finanzas > Mobiliario y equipo (spec 159), no a Inventario. Si ya está ahí, no se toca.
7. Existencia -1 en Eleventa = «no lleva inventario», no es faltante.
8. El inventario de la web no vale: manda Eleventa (Luis, 2026-12-29). La existencia se reemplaza aunque la web tuviera ventas de antes; solo se cuida lo que se movió en la web **después** de migrar.
9. Lo que ya no está en Eleventa se da de baja (`activo: false`), sin borrarlo: `migracion-bajas.csv`. Clientes, mascotas y usuarios no se tocan: la herramienta se detiene si algo saldría de Inventario, Servicios o la tabla de Peluquería.
10. No correr antes `import-emulator.mjs` ni `import-prod.mjs`: el primero reescribe `import-payload.json` y el segundo vuelve a poner +16%.

## Base nueva (día del cambio)

Los comandos se corren desde la carpeta del proyecto. Sin más variables trabajan contra el emulador. Para la base
real (solo con ok de Luis) se antepone `CONFIRM_PROD=katzen-a0e3e PDV_RTDB_TARGET=prod` y, además, para escribir
`PDV_CONFIRM_PROD=LUIS`.

**No borrar ni sobrescribir** la copia del 31-ago / 1-sep (`tmp/pdv-eleventa/PDVDATA.FDB` en la carpeta principal,
con duplicado en `tmp/revision/eleventa-1-sep/`): es la que tiene de agosto 2023 a agosto 2026. `extract.sh`
aparta la copia anterior con su fecha antes de copiar la nueva, pero conviene guardar además una fuera del proyecto.

1. Publicar antes el código que oculta insumos en Cobrar y muestra la categoría «Sueldos».
2. Cerrar la caja y Eleventa. Copiar `PDVDATA.FDB` ya cerrado. Desde aquí nadie cobra en Eleventa.
3. **Respaldo:** en la consola de Firebase, Realtime Database → Exportar JSON. Guardarlo fuera del proyecto.
4. **Extraer:** `PDV_FDB_SRC=/ruta/PDVDATA.FDB bash scripts/pdv-eleventa/extract.sh`
   (deja también `tmp/pdv-eleventa/historial.txt`). La última venta debe ser la del día del cierre.
5. **Catálogo y existencias:** `npm run pdv:migrar -- --reemplazar-existencias` y leer
   `tmp/pdv-eleventa/migracion.csv` (columna «Revisar»). Con ok, agregar `--aplicar`.
6. **Historial:** `npm run pdv:historial` compara; con ok, `npm run pdv:historial -- --aplicar`.
   - Va **sin** `--prefijo`: así solo entra lo que falta (del 29-dic-2026 en adelante) y no duplica lo ya cargado.
   - **Nunca carga las ventas de hoy**, para no meterlas al efectivo ni al corte de la web. Las del día del cierre
     entran corriendo este paso otra vez **al día siguiente** con la misma copia.
7. **Cuadre por mes:**
   `npm run pdv:cuadre -- --datos=tmp/pdv-eleventa/historial.txt --datos=ruta/historial-2023.txt:a-`
   (`:a-` es la copia vieja, que se cargó con `--prefijo=a-`). Solo lee; muestra los meses que no cuadran.
   Para incluir el último día, correrlo al día siguiente.
8. Vender y cancelar una prueba de producto, servicio con monto y paquete. Contar lo físico con Conteo.

### Deshacer

- Historial: `npm run pdv:historial -- --deshacer=tmp/pdv-eleventa/historial-aplicado-….json` (borra solo lo que
  puso esa carga).
- Catálogo y existencias: `npm run pdv:migrar -- --deshacer=tmp/pdv-eleventa/migracion-aplicada-….json`.

### Qué entra en el historial

Ventas y salidas de dinero (Finanzas) y movimientos de inventario. **No** entran: tickets en cero, entradas de
dinero (parecen el efectivo de apertura), ajustes de conteo ni movimientos de códigos sin producto en la web. Las
salidas con «sueldo» o «nómina» quedan en la categoría Sueldos, igual que las que nombran a alguien de
`tmp/pdv-eleventa/personal.txt` (un nombre por línea; no se sube porque el repositorio es público).
