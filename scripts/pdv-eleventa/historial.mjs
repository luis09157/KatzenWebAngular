import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectar } from './conexion.mjs';
import { CAJA, INVENTARIO, armarHistorial, leerHistorial } from './historial.lib.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opcion = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const aplicar = args.includes('--aplicar');
const archivoDeshacer = opcion('deshacer');
const target = process.env.PDV_RTDB_TARGET || 'emulator';

function abort(msg) {
  console.error(`\nNo se escribió nada. ${msg}\n`);
  process.exit(1);
}
const desconocidos = args.filter((a) => a !== '--aplicar' && !/^--(deshacer|hasta|datos|salida|prefijo)=.+/.test(a));
if (desconocidos.length) abort(`Opción desconocida: ${desconocidos.join(' ')}`);
if (aplicar && archivoDeshacer) abort('Usa --aplicar o --deshacer, no los dos.');

const salida = resolve(opcion('salida') || join(aqui, '../../tmp/pdv-eleventa'));
const db = await conectar({ script: 'pdv-eleventa/historial', target, escribe: aplicar || !!archivoDeshacer, abort });
const leer = async (ruta) => (await db.ref(ruta).once('value')).val() || {};
mkdirSync(salida, { recursive: true });
console.log(`Base: ${target === 'prod' ? 'PRODUCCIÓN' : 'emulador'}`);
const actuales = async () => {
  const [caja, inventario] = await Promise.all([leer(CAJA), leer(INVENTARIO)]);
  return { [CAJA]: caja, [INVENTARIO]: inventario };
};
const en = (base, ruta) => {
  const i = ruta.lastIndexOf('/');
  return base[ruta.slice(0, i)]?.[ruta.slice(i + 1)];
};
const sello = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

if (archivoDeshacer) {
  const previo = JSON.parse(readFileSync(resolve(archivoDeshacer), 'utf8'));
  if (previo.base !== target) abort(`Ese archivo es de "${previo.base}" y ahora apuntas a "${target}".`);
  const hoy = await actuales();
  // Solo se borra lo que puso esta carga y sigue siendo de Eleventa.
  const borrar = previo.rutas.filter((r) => en(hoy, r)?.origenPdv === 'eleventa');
  if (borrar.length) await db.ref().update(Object.fromEntries(borrar.map((r) => [r, null])));
  console.log(`Borrados: ${borrar.length} de ${previo.rutas.length}.`);
  process.exit(0);
}

const hoyLocal = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
const ayer = new Date(Date.parse(`${hoyLocal}T00:00:00Z`) - 86400e3).toISOString().slice(0, 10);
const pedido = opcion('hasta') || ayer;
if (!/^\d{4}-\d{2}-\d{2}$/.test(pedido)) abort('--hasta va como AAAA-MM-DD.');
// Nunca ventas de hoy: entrarían al efectivo y al corte del día en la web.
const hasta = pedido < hoyLocal ? pedido : ayer;

// Un nombre por línea o separados por coma. Va en tmp/ porque el repositorio es público.
const archivoPersonal = join(aqui, '../../tmp/pdv-eleventa/personal.txt');
const personal = existsSync(archivoPersonal)
  ? readFileSync(archivoPersonal, 'utf8')
      .split(/[\s,]+/)
      .filter(Boolean)
  : [];
console.log(`Nombres de personal para sueldos: ${personal.length}`);
const historial = leerHistorial(readFileSync(resolve(opcion('datos') || join(salida, 'historial.txt'))));
const [productos, hoy] = await Promise.all([leer('Katzen/Inventario/Productos'), actuales()]);
const r = armarHistorial(historial, productos, { hasta, prefijo: opcion('prefijo') || '', personal });
const nuevos = Object.fromEntries(Object.entries(r.registros).filter(([ruta]) => en(hoy, ruta) == null));

console.log(`Se carga hasta: ${hasta} (última venta de la copia: ${historial.ultimaVenta})`);
console.log(`Ventas: ${r.ventas} por $${r.totalVentas}`);
console.log(`Salidas de dinero: ${r.salidasDinero} por $${r.totalSalidas}`);
console.log(`Inventario: ${r.movimientos.salida} salidas y ${r.movimientos.entrada} entradas`);
console.log(`Códigos sin producto en la web (sus movimientos no entran): ${r.sinProducto.size}`);
r.omitidos.forEach((x) => console.log(`No entra: ${x}`));
console.log(
  `Ya estaban: ${Object.keys(r.registros).length - Object.keys(nuevos).length}. Por escribir: ${Object.keys(nuevos).length}`
);

if (!aplicar) {
  console.log('Solo se comparó. Para escribir: --aplicar');
  process.exit(0);
}
if (!Object.keys(nuevos).length) process.exit(0);
// Respaldo y archivo para deshacer ANTES de escribir.
const respaldo = join(salida, `respaldo-antes-historial-${sello}.json`);
writeFileSync(
  respaldo,
  JSON.stringify({ base: target, caja: await leer('Katzen/Caja'), movimientosInventario: hoy[INVENTARIO] })
);
const archivo = join(salida, `historial-aplicado-${sello}.json`);
writeFileSync(archivo, JSON.stringify({ base: target, rutas: Object.keys(nuevos) }));
await db.ref().update(nuevos);
const despues = await actuales();
const faltan = Object.keys(nuevos).filter((ruta) => en(despues, ruta)?.origenPdv !== 'eleventa');
if (faltan.length) {
  console.error(`REVISAR: ${faltan.length} no quedaron escritos.`);
  process.exit(2);
}
console.log(`Listo y comprobado. Respaldo: ${respaldo}`);
console.log(`Para deshacer: --deshacer=${archivo}`);
process.exit(0);
