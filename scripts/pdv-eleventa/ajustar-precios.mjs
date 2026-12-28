#!/usr/bin/env node
/**
 * Spec 064, corte — deja los precios de la web IGUALES a los de Eleventa (decisión de Luis, 2026-12-23).
 * No toca existencias ni costos. Lo que se cambió a mano en la web se respeta y sale en un reporte.
 *
 *   npm run pdv:precios                  compara contra el emulador y deja reportes; no escribe
 *   npm run pdv:precios -- --aplicar     escribe en el emulador
 *   npm run pdv:precios -- --deshacer=tmp/pdv-eleventa/precios-aplicados-….json
 *
 * Necesita la copia nueva (pdv-extract.json) y lo importado en septiembre (import-payload.json).
 * Producción: mismas variables que actualizar-existencias.mjs (ver conexion.mjs).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectar } from './conexion.mjs';
import { armarEscrituraPrecios, compararPrecios, csv, razonesParaNoAplicar, round2 } from './existencias.lib.mjs';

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
  (a) => !['--aplicar', '--permitir-copia-vieja'].includes(a) && !/^--deshacer=.+/.test(a)
);
if (desconocidos.length) abort(`Opción desconocida: ${desconocidos.join(' ')}`);
if (aplicar && archivoDeshacer) abort('Usa --aplicar o --deshacer, no los dos.');

const db = await conectar({
  script: 'pdv-eleventa/ajustar-precios',
  target,
  escribe: aplicar || !!archivoDeshacer,
  abort,
});
const leer = async (ruta) => (await db.ref(ruta).once('value')).val() || {};
const ahora = new Date().toISOString();
mkdirSync(outDir, { recursive: true });
console.log(`Base: ${target === 'prod' ? 'PRODUCCIÓN' : 'emulador'}`);

const precioActual = async (c) => round2((await db.ref(`${c.ruta}/precio_venta`).once('value')).val());

/** Escribe todo junto y vuelve a leer para comprobarlo. */
async function escribir(cambios) {
  await db.ref().update(armarEscrituraPrecios(cambios, ahora));
  const leidos = await Promise.all(cambios.map(precioActual));
  const mal = cambios.filter((c, i) => leidos[i] !== c.despues);
  if (mal.length) {
    console.error(`REVISAR: ${mal.length} precios no quedaron bien:`, mal.map((c) => c.codigo).join(', '));
    process.exit(2);
  }
}

if (archivoDeshacer) {
  const previo = JSON.parse(readFileSync(resolve(archivoDeshacer), 'utf8'));
  if (previo.base !== target) abort(`Ese archivo es de "${previo.base}" y ahora apuntas a "${target}".`);
  const leidos = await Promise.all(previo.cambios.map(precioActual));
  const regresar = previo.cambios.filter((c, i) => leidos[i] === c.despues);
  if (regresar.length) await escribir(regresar.map((c) => ({ ...c, antes: c.despues, despues: c.antes })));
  console.log(
    `Regresados: ${regresar.length}. Sin tocar porque ya cambiaron: ${previo.cambios.length - regresar.length}`
  );
  process.exit(0);
}

const cargar = (nombre, falta) => {
  const ruta = join(outDir, nombre);
  if (!existsSync(ruta)) abort(falta);
  return JSON.parse(readFileSync(ruta, 'utf8'));
};
const extract = cargar(
  'pdv-extract.json',
  'Falta la copia de Eleventa. Corre antes: bash scripts/pdv-eleventa/extract.sh'
);
const importado = cargar(
  'import-payload.json',
  'Falta import-payload.json: sin él no se sabe qué precios se editaron a mano.'
);

const [productos, servicios] = await Promise.all([
  leer('Katzen/Inventario/Productos'),
  leer('Katzen/ServiciosClinica'),
]);
const r = compararPrecios(extract.productos || [], importado.productos || [], productos, servicios);

const columnas = [
  ['tipo', 'Tipo'],
  ['codigo', 'Código'],
  ['nombre', 'Nombre'],
  ['antes', 'Precio web hoy'],
  ['despues', 'Precio Eleventa'],
];
const reportes = {
  'precios-cambios.csv': [columnas, r.cambios],
  'precios-cambiados-a-mano.csv': [columnas, r.cambiadosAMano],
  'precios-otra-unidad.csv': [columnas, r.otraUnidad],
  'precios-costo-mayor.csv': [[...columnas, ['costo', 'Costo']], r.costoMayor],
  'precios-sin-precio-en-eleventa.csv': [columnas, r.sinPrecio],
};
for (const [nombre, [cols, filas]] of Object.entries(reportes)) writeFileSync(join(outDir, nombre), csv(cols, filas));

console.log(`Última venta en la copia: ${extract.ultimaVenta || 'desconocida'}`);
console.log(`Ya iguales a Eleventa: ${r.iguales}`);
console.log(`Por cambiar: ${r.cambios.length}`);
console.log(`Cambiados a mano en la web, se respetan: ${r.cambiadosAMano.length}`);
console.log(`En ml, tabletas o dosis en la web, revisar a mano: ${r.otraUnidad.length}`);
console.log(`Sin precio en Eleventa, sin tocar: ${r.sinPrecio.length}`);
console.log(`Códigos repetidos, sin tocar: ${r.codigosRepetidos.length}`);
console.log(`Quedarían con costo igual o mayor al precio (revisar): ${r.costoMayor.length}`);
console.log('Reportes: tmp/pdv-eleventa/precios-*.csv');

const eleventaWeb = Object.values(productos).filter((p) => p?.origenPdv === 'eleventa' && p.activo !== false);
const codigos = new Set((extract.productos || []).map((f) => String(f.codigo).trim().toUpperCase()));
const razones = razonesParaNoAplicar(
  { esperados: eleventaWeb.length, encontrados: eleventaWeb.filter((p) => codigos.has(p.pdvCodigo)).length },
  extract.ultimaVenta,
  { permitirCopiaVieja: args.includes('--permitir-copia-vieja') }
);
if (!aplicar) {
  razones.forEach((x) => console.log(`Aviso: ${x}`));
  console.log('Solo se comparó. Para escribir: --aplicar');
  process.exit(0);
}
if (razones.length) abort(razones.join(' '));
if (!r.cambios.length) {
  console.log('Nada por cambiar.');
  process.exit(0);
}
// Se guarda ANTES de escribir: con este archivo se deshace.
const archivo = join(outDir, `precios-aplicados-${ahora.replace(/[:.]/g, '-').slice(0, 19)}.json`);
writeFileSync(archivo, JSON.stringify({ base: target, aplicadoEn: ahora, cambios: r.cambios }, null, 2));
await escribir(r.cambios);
console.log(`Listo: ${r.cambios.length} precios iguales a Eleventa y comprobados.`);
console.log(`Para deshacer: --deshacer=${archivo}`);
process.exit(0);
