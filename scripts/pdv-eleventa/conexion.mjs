/**
 * Spec 064 — conexión de los scripts del corte. Emulador local por defecto.
 * Producción: leer pide CONFIRM_PROD=katzen-a0e3e; escribir, además PDV_CONFIRM_PROD=LUIS.
 */
import { assertProdConfirmed, PROD_DATABASE_URL, PROD_PROJECT_ID } from '../lib/guard-prod.mjs';

export async function conectar({ script, target, escribe, abort }) {
  if (!['emulator', 'prod'].includes(target)) abort('PDV_RTDB_TARGET debe ser emulator o prod.');
  let appOptions;
  if (target === 'prod') {
    assertProdConfirmed({ script });
    if (escribe && process.env.PDV_CONFIRM_PROD !== 'LUIS')
      abort('Escribir en producción exige también PDV_CONFIRM_PROD=LUIS.');
    const { applicationDefault } = await import('firebase-admin/app');
    appOptions = { credential: applicationDefault(), projectId: PROD_PROJECT_ID, databaseURL: PROD_DATABASE_URL };
  } else {
    const host = (process.env.FIREBASE_DATABASE_EMULATOR_HOST ||= '127.0.0.1:9000');
    if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/i.test(host)) abort(`"${host}" no es un emulador local.`);
    const ns = process.env.PDV_RTDB_NAMESPACE || 'katzen-a0e3e-default-rtdb';
    await fetch(`http://${host}/.json?ns=${ns}&shallow=true`).catch(() =>
      abort(`El emulador no responde en ${host}. Arranca: npm run emulators`)
    );
    appOptions = { projectId: 'demo-katzen-pdv', databaseURL: `http://${host}?ns=${ns}` };
  }

  const { initializeApp } = await import('firebase-admin/app');
  const { getDatabase } = await import('firebase-admin/database');
  initializeApp(appOptions);
  return getDatabase();
}
