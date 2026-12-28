#!/usr/bin/env node
/**
 * Spec 064, corte — pone las existencias de la web iguales a la última copia de Eleventa.
 *
 * NO cambia precios, nombres ni categorías, y no da de alta productos: eso lo hacía import-prod.mjs,
 * que no debe repetirse (reescribe precios).
 *
 *   npm run pdv:existencias                     compara contra el emulador y deja reportes; no escribe
 *   npm run pdv:existencias -- --aplicar        escribe en el emulador
 *   npm run pdv:existencias -- --deshacer=tmp/pdv-eleventa/existencias-aplicadas-….json
 *
 * Opciones: --incluir-con-movimientos (también los que ya se movieron en la web)
 *           --permitir-copia-vieja    (solo ensayos)
 *
 * Producción (solo Luis autoriza), leer:     CONFIRM_PROD=katzen-a0e3e PDV_RTDB_TARGET=prod …
 * Producción, --aplicar o --deshacer, además: PDV_CONFIRM_PROD=LUIS
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectar } from './conexion.mjs';
import { armarDeshacer, armarEscritura, compararExistencias, csv, razonesParaNoAplicar } from './existencias.lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = join(root, 'tmp/pdv-eleventa');
const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const archivoDeshacer = args.find((a) => a.startsWith('--deshacer='))?.slice('--deshacer='.length);
const target = process.env.PDV_RTDB_TARGET || 'emulator';

function abort(msg) {
  console.error(`\nNo se escribió nada. ${msg}\n`);
  process.exit(1);
}

const desconocidos = args.filter(
  (a) => !['--aplicar', '--incluir-con-movimientos', '--permitir-copia-vieja'].includes(a) && !/^--deshacer=.+/.test(a)
);
if (desconocidos.length) abort(`Opción desconocida: ${desconocidos.join(' ')}`);
if (aplicar && archivoDeshacer) abort('Usa --aplicar o --deshacer, no los dos.');

const db = await conectar({
  script: 'pdv-eleventa/actualizar-existencias',
  target,
  escribe: aplicar || !!archivoDeshacer,
  abort,
});
const leer = async (ruta) => (await db.ref(ruta).once('value')).val() || {};
const nuevoId = () => db.ref('Katzen/Inventario/Movimientos').push().key;

const ahora = new Date().toISOString();
const sello = ahora.replace(/[:.]/g, '-').slice(0, 19);
mkdirSync(outDir, { recursive: true });
console.log(`Base: ${target === 'prod' ? 'PRODUCCIÓN' : 'emulador'}`);

/** Escribe todo junto y vuelve a leer para comprobarlo. */
async function escribir(cambios, motivo) {
  await db.ref().update(armarEscritura(cambios, { ahora, motivo, nuevoId }));
  const web = await leer('Katzen/Inventario/Productos');
  const mal = cambios.filter((c) => Number(web[c.id]?.stock_actual) !== c.despues);
  if (mal.length) {
    console.error(
      `REVISAR: ${mal.length} productos no quedaron como se esperaba:`,
      mal.map((c) => c.codigo).join(', ')
    );
    process.exit(2);
  }
}

if (archivoDeshacer) {
  const previo = JSON.parse(readFileSync(resolve(archivoDeshacer), 'utf8'));
  if (previo.base !== target) abort(`Ese archivo es de "${previo.base}" y ahora apuntas a "${target}".`);
  const { regresar, movidos } = armarDeshacer(previo.cambios, await leer('Katzen/Inventario/Productos'));
  if (regresar.length) await escribir(regresar, 'Se deshizo la carga de existencias desde Eleventa');
  console.log(`Regresados: ${regresar.length}. Sin tocar porque ya se movieron: ${movidos.length}`);
  movidos.forEach((c) => console.log(`  ${c.codigo} ${c.nombre}`));
  process.exit(0);
}

const extractPath = join(outDir, 'pdv-extract.json');
if (!existsSync(extractPath)) abort('Falta la copia de Eleventa. Corre antes: bash scripts/pdv-eleventa/extract.sh');
const extract = JSON.parse(readFileSync(extractPath, 'utf8'));

const [productos, movimientos] = await Promise.all([
  leer('Katzen/Inventario/Productos'),
  leer('Katzen/Inventario/Movimientos'),
]);
const r = compararExistencias(extract.productos || [], productos, movimientos, {
  incluirConMovimientos: args.includes('--incluir-con-movimientos'),
});

const basicas = [
  ['codigo', 'Código'],
  ['nombre', 'Producto'],
  ['departamento', 'Departamento'],
  ['eleventa', 'Existencia en Eleventa'],
];
const antesDespues = [...basicas, ['antes', 'Web antes'], ['despues', 'Web después']];
const reportes = {
  'existencias-cambios.csv': [antesDespues, r.cambios],
  'existencias-revisar-movidos-en-web.csv': [antesDespues, r.conMovimientosWeb],
  'existencias-contar-negativos.csv': [[...basicas, ['contado', 'Contado en anaquel']], r.negativos],
  'existencias-contar-otra-unidad.csv': [
    [...basicas, ['web', 'Existencia en la web'], ['unidad', 'Unidad en la web'], ['contado', 'Contado en anaquel']],
    r.otraUnidad,
  ],
  'existencias-no-llevan-inventario.csv': [
    [...basicas.slice(0, 3), ['web', 'Existencia en la web']],
    r.noLlevanInventario,
  ],
  'existencias-productos-nuevos.csv': [
    [...basicas, ['costo', 'Costo'], ['precioEleventa', 'Precio en Eleventa']],
    r.nuevos,
  ],
  'existencias-ya-no-estan.csv': [[...basicas.slice(0, 2), ['web', 'Existencia en la web']], r.yaNoEstan],
  'existencias-precios-distintos.csv': [
    [
      ...basicas.slice(0, 3),
      ['costoEleventa', 'Costo Eleventa'],
      ['costoWeb', 'Costo web'],
      ['precioEleventa', 'Precio Eleventa'],
      ['precioWeb', 'Precio web'],
    ],
    r.precios,
  ],
};
for (const [nombre, [columnas, filas]] of Object.entries(reportes))
  writeFileSync(join(outDir, nombre), csv(columnas, filas));

console.log(`Última venta en la copia: ${extract.ultimaVenta || 'desconocida'}`);
console.log(`Productos de Eleventa en la web: ${r.encontrados} de ${r.esperados}`);
console.log(`Ya iguales: ${r.iguales}`);
console.log(`Por cambiar: ${r.cambios.length}`);
console.log(`Movidos en la web, se dejan para revisar: ${r.conMovimientosWeb.length}`);
console.log(`En ml, tabletas o dosis en la web, contar a mano: ${r.otraUnidad.length}`);
console.log(`Negativos en Eleventa, quedan en 0 y hay que contarlos: ${r.negativos.length}`);
console.log(
  `No llevan inventario en Eleventa y siguen en Inventario (pásalos a Servicios): ${r.noLlevanInventario.length}`
);
console.log(`Nuevos en Eleventa, sin dar de alta: ${r.nuevos.length}`);
console.log(`Ya no están en Eleventa, sin tocar: ${r.yaNoEstan.length}`);
console.log(
  `Códigos repetidos, sin tocar: ${r.codigosRepetidos.length}`,
  r.codigosRepetidos.map((c) => c.codigo).join(', ')
);
console.log(`Con costo o precio distinto (solo informa): ${r.precios.length}`);
console.log('Reportes: tmp/pdv-eleventa/existencias-*.csv');

const razones = razonesParaNoAplicar(r, extract.ultimaVenta, {
  permitirCopiaVieja: args.includes('--permitir-copia-vieja'),
});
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
const archivo = join(outDir, `existencias-aplicadas-${sello}.json`);
writeFileSync(archivo, JSON.stringify({ base: target, aplicadoEn: ahora, cambios: r.cambios }, null, 2));
await escribir(r.cambios, `Existencias de Eleventa al ${String(extract.ultimaVenta || ahora).slice(0, 10)}`);
console.log(`Listo: ${r.cambios.length} productos actualizados y comprobados.`);
console.log(`Para deshacer: --deshacer=${archivo}`);
process.exit(0);
