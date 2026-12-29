#!/usr/bin/env node
/**
 * Spec 064, corte — trae TODO el catálogo de Eleventa: productos, existencias, costos, servicios e insumos.
 *
 *   npm run pdv:migrar                  compara contra el emulador y deja el reporte; no escribe
 *   npm run pdv:migrar -- --aplicar     escribe en el emulador
 *   npm run pdv:migrar -- --deshacer=tmp/pdv-eleventa/migracion-aplicada-….json
 *
 * --reemplazar-existencias: la migración final, después de la prueba. Lo vendido en la prueba no cuenta.
 *
 * Correr con la clínica cerrada: si alguien vende mientras escribe, esa existencia se pisaría.
 * Producción: mismas variables que actualizar-existencias.mjs (ver conexion.mjs).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectar } from './conexion.mjs';
import { csv, razonesParaNoAplicar } from './existencias.lib.mjs';
import { DESTINOS, armarMigracion, igual, rutasNoPermitidas, valorEn } from './migracion.lib.mjs';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '../../tmp/pdv-eleventa');
const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const archivoDeshacer = args.find((a) => a.startsWith('--deshacer='))?.slice('--deshacer='.length);
const target = process.env.PDV_RTDB_TARGET || 'emulator';

function abort(msg) {
  console.error(`\nNo se escribió nada. ${msg}\n`);
  process.exit(1);
}
const desconocidos = args.filter(
  (a) => !['--aplicar', '--permitir-copia-vieja', '--reemplazar-existencias'].includes(a) && !/^--deshacer=.+/.test(a)
);
if (desconocidos.length) abort(`Opción desconocida: ${desconocidos.join(' ')}`);
if (aplicar && archivoDeshacer) abort('Usa --aplicar o --deshacer, no los dos.');

const db = await conectar({
  script: 'pdv-eleventa/migrar',
  target,
  escribe: aplicar || !!archivoDeshacer,
  abort,
});
const leer = async (ruta) => (await db.ref(ruta).once('value')).val();
mkdirSync(outDir, { recursive: true });
console.log(`Base: ${target === 'prod' ? 'PRODUCCIÓN' : 'emulador'}`);

/** Un registro nuevo se reconoce por su id y su hora; un campo, por su valor. */
const sigueIgual = (hoy, despues) =>
  despues && typeof despues === 'object' && despues.id
    ? hoy?.id === despues.id && (hoy.updated_at ?? hoy.created_at) === (despues.updated_at ?? despues.created_at)
    : igual(hoy, despues);

async function comprobar(updates) {
  const rutas = Object.keys(updates);
  const hoy = await Promise.all(rutas.map(leer));
  return rutas.filter((r, i) => !sigueIgual(hoy[i], updates[r]));
}

if (archivoDeshacer) {
  const previo = JSON.parse(readFileSync(resolve(archivoDeshacer), 'utf8'));
  if (previo.base !== target) abort(`Ese archivo es de "${previo.base}" y ahora apuntas a "${target}".`);
  const cambiaron = new Set(await comprobar(previo.updates));
  const regresar = Object.fromEntries(Object.entries(previo.antes).filter(([r]) => !cambiaron.has(r)));
  if (Object.keys(regresar).length) await db.ref().update(regresar);
  console.log(`Regresados: ${Object.keys(regresar).length}. Sin tocar porque ya cambiaron: ${cambiaron.size}`);
  process.exit(0);
}

const cargar = (nombre, falta) => {
  const ruta = join(outDir, nombre);
  if (!existsSync(ruta)) abort(falta);
  return JSON.parse(readFileSync(ruta, 'utf8'));
};
const extract = cargar('pdv-extract.json', 'Falta la copia de Eleventa. Corre antes: extract.sh');
const importado = cargar('import-payload.json', 'Falta import-payload.json: sin él no se sabe qué se editó a mano.');

const [productos, servicios, movimientos, tarifas, equipo] = await Promise.all(
  [
    'Katzen/Inventario/Productos',
    'Katzen/ServiciosClinica',
    'Katzen/Inventario/Movimientos',
    'Katzen/Finanzas/TarifasPeluqueria',
    'Katzen/Finanzas/Equipo',
  ].map(leer)
);
const ahora = new Date().toISOString();
const raiz = {
  Katzen: {
    Inventario: { Productos: productos || {}, Movimientos: movimientos || {} },
    ServiciosClinica: servicios || {},
    Finanzas: { TarifasPeluqueria: tarifas || {}, Equipo: equipo || {} },
  },
};
const r = armarMigracion(
  extract.productos || [],
  { productos, servicios, movimientos, tarifas, equipo },
  importado.productos || [],
  {
    ahora,
    nuevoId: () => db.ref('Katzen').push().key,
    reemplazarExistencias: args.includes('--reemplazar-existencias'),
  }
);

const fuera = rutasNoPermitidas(r.updates);
if (fuera.length) abort(`Se iba a escribir fuera del inventario: ${fuera[0]}`);

const filas = r.renglones.map((x) => ({
  codigo: x.codigo,
  nombre: x.nombre,
  destino: DESTINOS[x.destino],
  costo: x.costo,
  precio: x.variable ? 'pide el monto' : x.precio,
  precioWeb: x.precioWeb ?? '',
  existencia: x.existencia ?? '',
  existenciaWeb: x.existenciaWeb ?? '',
  acciones: x.acciones.join('; '),
  avisos: x.avisos.join('; '),
}));
writeFileSync(
  join(outDir, 'migracion.csv'),
  csv(
    [
      ['codigo', 'Código'],
      ['nombre', 'Nombre'],
      ['destino', 'Va a'],
      ['costo', 'Costo'],
      ['precio', 'Precio Eleventa'],
      ['precioWeb', 'Precio web hoy'],
      ['existencia', 'Existencia Eleventa'],
      ['existenciaWeb', 'Existencia web hoy'],
      ['acciones', 'Qué se hace'],
      ['avisos', 'Revisar'],
    ],
    filas
  )
);
const cuenta = {};
for (const x of r.renglones)
  for (const a of x.acciones)
    cuenta[`${DESTINOS[x.destino]}: ${a}`] = (cuenta[`${DESTINOS[x.destino]}: ${a}`] || 0) + 1;
console.log(`Última venta en la copia: ${extract.ultimaVenta || 'desconocida'}`);
for (const [k, n] of Object.entries(cuenta).sort()) console.log(`${k}: ${n}`);
console.log(`Con algo por revisar: ${r.renglones.filter((x) => x.avisos.length).length}`);
const bajas = [...r.soloWeb, ...r.serviciosSoloWeb].filter((x) => x.baja);
writeFileSync(
  join(outDir, 'migracion-bajas.csv'),
  csv(
    [
      ['codigo', 'Código'],
      ['nombre', 'Nombre'],
      ['existencia', 'Existencia web'],
    ],
    bajas
  )
);
console.log(`Ya no están en Eleventa, se dan de baja: ${bajas.length} (tmp/pdv-eleventa/migracion-bajas.csv)`);
console.log(`Escrituras: ${Object.keys(r.updates).length}. Reporte: tmp/pdv-eleventa/migracion.csv`);

const eleventaWeb = Object.values(productos || {}).filter((p) => p?.origenPdv === 'eleventa' && p.activo !== false);
const codigos = new Set(r.renglones.map((x) => x.codigo));
const razones = razonesParaNoAplicar(
  { esperados: eleventaWeb.length, encontrados: eleventaWeb.filter((p) => codigos.has(p.pdvCodigo)).length },
  extract.ultimaVenta,
  // Desde septiembre borraron ~50 productos de Eleventa: 0.9 frenaría la copia buena.
  { minimo: 0.8, permitirCopiaVieja: args.includes('--permitir-copia-vieja') }
);
if (!aplicar) {
  razones.forEach((x) => console.log(`Aviso: ${x}`));
  console.log('Solo se comparó. Para escribir: --aplicar');
  process.exit(0);
}
if (razones.length) abort(razones.join(' '));
if (!Object.keys(r.updates).length) {
  console.log('Nada por cambiar.');
  process.exit(0);
}
// Se guarda ANTES de escribir: con este archivo se deshace.
const antes = Object.fromEntries(Object.keys(r.updates).map((ruta) => [ruta, valorEn(raiz, ruta)]));
const archivo = join(outDir, `migracion-aplicada-${ahora.replace(/[:.]/g, '-').slice(0, 19)}.json`);
writeFileSync(archivo, JSON.stringify({ base: target, aplicadoEn: ahora, updates: r.updates, antes }, null, 2));
await db.ref().update(r.updates);
const mal = await comprobar(r.updates);
if (mal.length) {
  console.error(`REVISAR: ${mal.length} datos no quedaron bien:`, mal.slice(0, 20).join(', '));
  process.exit(2);
}
console.log('Listo y comprobado.');
console.log(`Para deshacer: --deshacer=${archivo}`);
process.exit(0);
