#!/usr/bin/env node
/**
 * Cuadre por mes: ventas y salidas de dinero de las copias de Eleventa contra la web. Solo lee.
 *
 *   npm run pdv:cuadre -- --datos=tmp/pdv-eleventa/historial.txt --datos=otra/historial-2023.txt:a-
 *
 * `:a-` es el prefijo con el que se cargó esa copia. Producción: ver conexion.mjs.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { conectar } from './conexion.mjs';
import { CAJA, armarHistorial, cuadrePorMes, leerHistorial } from './historial.lib.mjs';

function abort(msg) {
  console.error(`\n${msg}\n`);
  process.exit(1);
}
const args = process.argv.slice(2);
const datos = args.filter((a) => /^--datos=.+/.test(a)).map((a) => a.slice('--datos='.length));
if (!datos.length || datos.length !== args.length) abort('Uso: --datos=historial.txt[:prefijo] (se puede repetir).');

const target = process.env.PDV_RTDB_TARGET || 'emulator';
const db = await conectar({ script: 'pdv-eleventa/cuadre', target, escribe: false, abort });

const hoy = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
const ayer = new Date(Date.parse(`${hoy}T00:00:00Z`) - 86400e3).toISOString().slice(0, 10);
const esperados = {};
for (const dato of datos) {
  const [ruta, prefijo = ''] = dato.split(':');
  const { registros } = armarHistorial(leerHistorial(readFileSync(resolve(ruta))), {}, { hasta: ayer, prefijo });
  Object.assign(esperados, registros);
}
const meses = cuadrePorMes(esperados, (await db.ref(CAJA).once('value')).val());

const texto = (t) => `${t.ventas} ventas $${t.montoVentas} · ${t.salidas} salidas $${t.montoSalidas}`;
const mal = meses.filter((m) => !m.cuadra);
for (const m of mal) console.log(`${m.mes}\n  Eleventa: ${texto(m.eleventa)}\n  Web:      ${texto(m.web)}`);
const suma = (lado) =>
  meses.reduce(
    (s, m) => {
      for (const k of Object.keys(s)) s[k] = Math.round((s[k] + m[lado][k]) * 100) / 100;
      return s;
    },
    { ventas: 0, montoVentas: 0, salidas: 0, montoSalidas: 0 }
  );
console.log(`Meses revisados: ${meses.length}. Con diferencias: ${mal.length}.`);
console.log(`Total Eleventa: ${texto(suma('eleventa'))}`);
console.log(`Total web:      ${texto(suma('web'))}`);
process.exit(mal.length ? 2 : 0);
