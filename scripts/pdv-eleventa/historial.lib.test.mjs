import assert from 'node:assert/strict';
import { test } from 'node:test';
import { armarHistorial, categoriaSalida, cuadrePorMes, leerHistorial } from './historial.lib.mjs';

const texto = [
  'U|2026-12-28 12:00:00.0000',
  'T|1|1|2026-12-01 10:00:00.0000|100|40|e|0',
  'L|1|A1|Consulta|1|100|Consultorio',
  'M|1|s|500|2026-12-02 10:00:00.0000|Sueldo de prueba',
  'M|2|e|900|2026-12-02 10:00:00.0000|',
  'H|1|s|5|1|2026-12-01 10:00:00.0000|A1',
].join('\n');
const armar = (prefijo) =>
  armarHistorial(leerHistorial(Buffer.from(texto)), { p1: { pdvCodigo: 'a1' } }, { hasta: '2026-12-28', prefijo });

test('clasifica las salidas de dinero', () => {
  assert.equal(categoriaSalida('Suledos'), 'sueldos');
  assert.equal(categoriaSalida('Sueldos y Comisión'), 'sueldos');
  assert.equal(categoriaSalida('Renta'), 'operativo');
  assert.equal(categoriaSalida('Devolución "Consulta", Folio 1'), 'otro');
  assert.equal(categoriaSalida('vacaciones Ana'), 'proveedores');
  assert.equal(categoriaSalida('vacaciones Ana', ['ana']), 'sueldos');
  assert.equal(categoriaSalida('manzana', ['ana']), 'proveedores');
});

test('el prefijo separa las llaves de dos copias; sin él quedan igual', () => {
  assert.ok(Object.keys(armar().registros).every((k) => /eleventa-[tmh]1$/.test(k)));
  assert.ok(Object.keys(armar('a-').registros).every((k) => /eleventa-a-[tmh]1$/.test(k)));
});

test('cuadre: avisa el mes en que falta algo y no cuenta lo de la web', () => {
  const caja = Object.fromEntries(Object.entries(armar().registros).filter(([k]) => k.includes('/Caja/')));
  assert.equal(cuadrePorMes(caja, { ...caja, x: { tipo: 'ingreso', monto: 1, fecha: '2026-12-03' } })[0].cuadra, true);
  const sinSalida = Object.fromEntries(Object.entries(caja).filter(([k]) => !k.endsWith('m1')));
  assert.equal(cuadrePorMes(caja, sinSalida)[0].cuadra, false);
});
