/**
 * Spec 115.3 — pruebas de reglas RTDB contra el emulador (CI: .github/workflows/rules-test.yml).
 * Personal (role staff) entra; cliente solo a lo suyo; role «none» (dado de baja), sin rol y sin sesión: fuera.
 * Uso: firebase emulators:exec --only database --project demo-katzen "node scripts/rules-test.mjs"
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, get, set, update, query, orderByChild, equalTo } from 'firebase/database';

const env = await initializeTestEnvironment({
  projectId: 'demo-katzen',
  database: { rules: readFileSync('database.rules.json', 'utf8'), host: '127.0.0.1', port: 9000 },
});

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.database();
  await set(ref(db, 'Katzen/Cliente/c1'), { nombre: 'Ana', activo: true, portalActivo: true });
  await set(ref(db, 'Katzen/Cliente/c2'), { nombre: 'Beto', activo: true });
  await set(ref(db, 'Katzen/Mascota/m1'), { nombre: 'Coco', idCliente: 'c1' });
  await set(ref(db, 'Katzen/Mascota/m2'), { nombre: 'Rex', idCliente: 'c2' });
  await set(ref(db, 'Katzen/Caja/Movimientos/x1'), { monto: 100 });
  await set(ref(db, 'Katzen/AuthPerfiles/uNone'), { role: 'staff', activo: false });
  await set(ref(db, 'Katzen/Usuarios/uNone'), { nombre: 'QA', perfil: 'doctor', activo: false });
});

const staff = env.authenticatedContext('uStaff', { role: 'staff', staffRole: 'doctor' }).database();
const admin = env.authenticatedContext('uAdmin', { role: 'staff', staffRole: 'administrador' }).database();
const client = env.authenticatedContext('uClient', { role: 'client', clienteId: 'c1' }).database();
const none = env.authenticatedContext('uNone', { role: 'none' }).database();
const sinRol = env.authenticatedContext('uSinRol', {}).database();
const anon = env.unauthenticatedContext().database();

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
await t('lee clientes', assertSucceeds(get(ref(staff, 'Katzen/Cliente'))));
await t('escribe un cliente', assertSucceeds(update(ref(staff, 'Katzen/Cliente/c2'), { nota: 'x' })));
await t('lee caja', assertSucceeds(get(ref(staff, 'Katzen/Caja'))));
await t(
  'escribe contador de folios del día (spec 124)',
  assertSucceeds(set(ref(staff, 'Katzen/Caja/FoliosTicket/20261117'), 1))
);
await t(
  'aparta ticket del día (spec 124)',
  assertSucceeds(set(ref(staff, 'Katzen/Caja/TicketDelDia/2026-11-17/c1'), 'v1'))
);
await t(
  'registra un error (spec 134)',
  assertSucceeds(
    set(ref(staff, 'Katzen/Diagnostico/Errores/2026-12-23/e1'), {
      tipo: 'no_controlado',
      mensaje: 'x',
      firma: 'e1',
      fecha: '2026-12-23T00:00:00Z',
    })
  )
);
await t(
  'NO cambia un error ya guardado (spec 134)',
  assertFails(
    set(ref(staff, 'Katzen/Diagnostico/Errores/2026-12-23/e1'), {
      tipo: 'no_controlado',
      mensaje: 'x',
      firma: 'e1',
      fecha: '2026-12-23T00:00:00Z',
    })
  )
);
await t(
  'NO guarda un error sin mensaje (spec 134)',
  assertFails(set(ref(staff, 'Katzen/Diagnostico/Errores/2026-12-23/e2'), { tipo: 'x' }))
);
await t(
  'suma uso del día (spec 134)',
  assertSucceeds(update(ref(staff, 'Katzen/Diagnostico/Uso/2026-12-23'), { 'pantallas/admin_inicio': 3 }))
);
await t('lee diagnóstico (spec 134)', assertSucceeds(get(ref(staff, 'Katzen/Diagnostico'))));
await t(
  'borra un día viejo de errores (spec 134)',
  assertSucceeds(set(ref(staff, 'Katzen/Diagnostico/Errores/2026-12-23'), null))
);

const retiro = { tipo: 'retiro', monto: 100, motivo: 'Banco', fecha: '2026-12-23', activo: true };
await t('administrador saca efectivo (spec 147)', assertSucceeds(set(ref(admin, 'Katzen/Caja/Efectivo/e1'), retiro)));
await t('veterinario NO saca efectivo (spec 147)', assertFails(set(ref(staff, 'Katzen/Caja/Efectivo/e2'), retiro)));
await t(
  'veterinario NO borra un retiro (spec 147)',
  assertFails(update(ref(staff, 'Katzen/Caja/Efectivo/e1'), { activo: false }))
);

console.log('Cliente del portal');
await t('NO lee todos los clientes', assertFails(get(ref(client, 'Katzen/Cliente'))));
await t('lee su propia ficha', assertSucceeds(get(ref(client, 'Katzen/Cliente/c1'))));
await t('NO lee la ficha de otro', assertFails(get(ref(client, 'Katzen/Cliente/c2'))));
await t(
  'lee sus mascotas por consulta',
  assertSucceeds(get(query(ref(client, 'Katzen/Mascota'), orderByChild('idCliente'), equalTo('c1'))))
);
await t('NO escribe mascotas', assertFails(update(ref(client, 'Katzen/Mascota/m1'), { nombre: 'X' })));
await t('NO lee diagnóstico (spec 134)', assertFails(get(ref(client, 'Katzen/Diagnostico'))));
await t(
  'NO toca contadores de caja (spec 124)',
  assertFails(set(ref(client, 'Katzen/Caja/FoliosTicket/20261117'), 99))
);

for (const [quien, db] of [
  ['Personal dado de baja (role none)', none],
  ['Cuenta sin rol', sinRol],
  ['Sin sesión', anon],
]) {
  console.log(quien);
  await t('NO lee clientes', assertFails(get(ref(db, 'Katzen/Cliente'))));
  await t('NO escribe clientes', assertFails(update(ref(db, 'Katzen/Cliente/c2'), { nota: 'x' })));
  await t('NO lee caja', assertFails(get(ref(db, 'Katzen/Caja'))));
  await t('NO lee mascotas', assertFails(get(ref(db, 'Katzen/Mascota'))));
  await t('NO lee diagnóstico (spec 134)', assertFails(get(ref(db, 'Katzen/Diagnostico'))));
  await t(
    'NO escribe errores (spec 134)',
    assertFails(
      set(ref(db, 'Katzen/Diagnostico/Errores/2026-12-23/z'), {
        tipo: 'no_controlado',
        mensaje: 'x',
        firma: 'e1',
        fecha: '2026-12-23T00:00:00Z',
      })
    )
  );
}

console.log('Inicio de sesión (antes de tener rol)');
await t('lee su propio AuthPerfil', assertSucceeds(get(ref(none, 'Katzen/AuthPerfiles/uNone'))));
await t('lee su propio Usuario', assertSucceeds(get(ref(none, 'Katzen/Usuarios/uNone'))));

await env.cleanup();
console.log(`\n${ok} pruebas OK${process.exitCode ? ' — HAY FALLAS' : ''}`);
