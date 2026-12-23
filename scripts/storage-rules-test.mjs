/**
 * Spec 122 — pruebas de storage.rules contra el emulador (CI: .github/workflows/storage-rules-test.yml).
 * Personal (role staff) lee, sube y borra; cliente del portal, personal dado de baja (role none),
 * cuenta sin rol y sin sesión: nada. Se mantienen los límites de tamaño y tipo.
 * Uso: firebase emulators:exec --only storage --project demo-katzen "node scripts/storage-rules-test.mjs"
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const env = await initializeTestEnvironment({
  projectId: 'demo-katzen',
  storage: { rules: readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
});

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const meta = { contentType: 'image/png' };
const RUTAS = [
  'historiales_clinicos/m1/a.png',
  'Mascotas/m1.png',
  'Clientes/c1.png',
  'Inventario/Productos/p1/f.png',
  'pacientes/m1/f.png',
  'clientes/c1/f.png',
];

await env.withSecurityRulesDisabled(async (ctx) => {
  for (const r of RUTAS) await uploadBytes(ref(ctx.storage(), r), png, meta);
});

const staff = env.authenticatedContext('uStaff', { role: 'staff', staffRole: 'doctor' }).storage();
const client = env.authenticatedContext('uClient', { role: 'client', clienteId: 'c1' }).storage();
const none = env.authenticatedContext('uNone', { role: 'none' }).storage();
const sinRol = env.authenticatedContext('uSinRol', {}).storage();
const anon = env.unauthenticatedContext().storage();

let ok = 0;
const t = async (nombre, p) => {
  try {
    await p;
    ok++;
    console.log('  ✓', nombre);
  } catch (e) {
    console.error('  ✗', nombre, '\n   ', e?.message || e);
    process.exitCode = 1;
  }
};

console.log('Personal');
for (const r of RUTAS) await t(`lee ${r}`, assertSucceeds(getBytes(ref(staff, r))));
await t('sube foto de mascota', assertSucceeds(uploadBytes(ref(staff, 'Mascotas/nueva.png'), png, meta)));
await t(
  'sube PDF a historial',
  assertSucceeds(uploadBytes(ref(staff, 'historiales_clinicos/m1/r.pdf'), png, { contentType: 'application/pdf' }))
);
await t('sube foto de producto', assertSucceeds(uploadBytes(ref(staff, 'Inventario/Productos/p1/n.png'), png, meta)));
await t('borra foto de mascota', assertSucceeds(deleteObject(ref(staff, 'Mascotas/nueva.png'))));
await t(
  'NO sube un PDF como foto de mascota',
  assertFails(uploadBytes(ref(staff, 'Mascotas/x.pdf'), png, { contentType: 'application/pdf' }))
);
await t(
  'NO sube foto de mascota de más de 5 MB',
  assertFails(uploadBytes(ref(staff, 'Mascotas/grande.png'), new Uint8Array(5 * 1024 * 1024 + 1), meta))
);
await t('NO escribe fuera de las rutas permitidas', assertFails(uploadBytes(ref(staff, 'otra/cosa.png'), png, meta)));

for (const [quien, st] of [
  ['Cliente del portal', client],
  ['Personal dado de baja (role none)', none],
  ['Cuenta sin rol', sinRol],
  ['Sin sesión', anon],
]) {
  console.log(quien);
  for (const r of RUTAS) await t(`NO lee ${r}`, assertFails(getBytes(ref(st, r))));
  await t('NO sube fotos', assertFails(uploadBytes(ref(st, 'Mascotas/intruso.png'), png, meta)));
  await t('NO borra fotos', assertFails(deleteObject(ref(st, 'Clientes/c1.png'))));
}

await env.cleanup();
console.log(`\n${ok} pruebas pasaron${process.exitCode ? ' — HAY FALLAS' : ''}.`);
