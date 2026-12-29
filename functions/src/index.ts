import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onValueWritten } from 'firebase-functions/v2/database';
import { setGlobalOptions } from 'firebase-functions/v2';
import { defineSecret } from 'firebase-functions/params';
import {
  generateSecurePassword,
  isPortalMailConfigured,
  sendPortalWelcomeEmail
} from './portal-mail';
import {
  buildPhoneConfirmMessage,
  isClienteLinkableForPortal,
  maskMxPhone,
  mascotaPerteneceACliente,
  normalizeMxPhone,
  resolvePhoneMatch,
  type PhoneMatchCandidate
} from './portal-phone-match.util';
import { bajaPortalAlBorrarCliente, type PerfilPortal } from './portal-baja.util';
import * as crypto from 'crypto';
import { CALLABLE_IO_TIMEOUT_MS, withDeadline } from './callable-deadline.util';

admin.initializeApp();
setGlobalOptions({ region: 'us-central1' });

/**
 * gen2 documenta `cors: true`: refleja el Origin del navegador
 * (web.app, firebaseapp.com y `ng serve`).
 * Un 504 del gateway no pasa por este middleware y llega sin ACAO;
 * el navegador lo reporta como CORS. Las lecturas RTDB/Auth van con tope interno.
 */
const callableCors = {
  cors: true,
  invoker: 'public' as const
};

/** Por debajo del timeout de Cloud Run para alcanzar a responder nosotros. */
const SYNC_MY_CLAIMS_TIMEOUT_SECONDS = 20;

/** Spec 067: respaldo semanal RTDB → Storage (solo lectura RTDB). NO desplegada sin autorización Luis. */
export { backupRtdbSemanal } from './backup-rtdb';

/** Secret Resend — debe existir en Secret Manager antes del deploy con `secrets: [...]`. */
const resendApiKey = defineSecret('RESEND_API_KEY');

/** Opciones comunes para callables que envían correo portal. */
const portalMailSecrets = { secrets: [resendApiKey] };

const db = admin.database();

interface AuthPerfil {
  authUid?: string;
  email?: string;
  role?: string;
  roles?: string[];
  staffRole?: string;
  clienteId?: string;
  activo?: boolean;
  mustChangePassword?: boolean;
}

interface StaffClaims {
  role: string;
  staffRole?: string;
  clienteId?: string;
  dualAccess?: boolean;
  mustChangePassword?: boolean;
}

function mapUsuarioPerfilToStaffRole(perfil: string | undefined): string {
  const p = String(perfil || '').toLowerCase();
  if (p === 'admin' || p === 'administrador') return 'administrador';
  if (p === 'super_admin' || p === 'superadmin') return 'super_admin';
  if (p === 'dueno' || p === 'dueño' || p === 'duena' || p === 'dueña') return 'super_admin';
  if (p === 'doctor') return 'doctor';
  if (p === 'recepcionista') return 'recepcionista';
  if (p === 'peluquero') return 'peluquero';
  return p || 'doctor';
}

function buildClaimsFromPerfil(perfil: AuthPerfil | null): StaffClaims {
  if (!perfil || perfil.activo === false) {
    return { role: 'none' };
  }

  const roles = new Set<string>();
  if (Array.isArray(perfil.roles)) {
    perfil.roles.forEach(r => roles.add(String(r).toLowerCase()));
  }
  if (perfil.role) {
    roles.add(String(perfil.role).toLowerCase());
  }

  const staffAccess = roles.has('staff') || perfil.role === 'staff' || perfil.role === 'dual';
  const clientAccess =
    (roles.has('client') || perfil.role === 'client' || perfil.role === 'dual') && !!perfil.clienteId;

  let role = 'none';
  if (staffAccess && clientAccess) {
    role = 'staff';
  } else if (staffAccess) {
    role = 'staff';
  } else if (clientAccess) {
    role = 'client';
  }

  const staffRole = perfil.staffRole
    ? String(perfil.staffRole).toLowerCase()
    : staffAccess
      ? 'doctor'
      : undefined;

  return {
    role,
    staffRole,
    clienteId: perfil.clienteId || undefined,
    dualAccess: staffAccess && clientAccess,
    mustChangePassword: perfil.mustChangePassword === true
  };
}

async function isCallerAdmin(uid: string, token: admin.auth.DecodedIdToken): Promise<boolean> {
  const staffRole = String(token.staffRole || '').toLowerCase();
  if (
    staffRole === 'administrador' ||
    staffRole === 'admin' ||
    staffRole === 'super_admin' ||
    staffRole === 'dueno' ||
    staffRole === 'dueño'
  ) {
    return true;
  }

  const snap = await db.ref(`Katzen/Usuarios/${uid}/perfil`).once('value');
  const perfil = String(snap.val() || '').toLowerCase();
  return (
    perfil === 'administrador' ||
    perfil === 'admin' ||
    perfil === 'super_admin' ||
    perfil === 'dueno' ||
    perfil === 'dueño'
  );
}

/** Staff clínico (admin u otro perfil en Usuarios / claim staff). */
async function isCallerStaff(uid: string, token: admin.auth.DecodedIdToken): Promise<boolean> {
  if (await isCallerAdmin(uid, token)) {
    return true;
  }
  const role = String(token.role || '').toLowerCase();
  if (role === 'staff') {
    return true;
  }
  const snap = await db.ref(`Katzen/Usuarios/${uid}`).once('value');
  if (!snap.exists()) {
    return false;
  }
  const data = snap.val() as { activo?: boolean } | null;
  return data?.activo !== false;
}

async function syncClaimsForUid(uid: string): Promise<StaffClaims> {
  const snap = await withDeadline(
    db.ref(`Katzen/AuthPerfiles/${uid}`).once('value'),
    CALLABLE_IO_TIMEOUT_MS,
    'La base de datos'
  );
  const perfil = (snap.val() || null) as AuthPerfil | null;
  const claims = buildClaimsFromPerfil(perfil);
  // null explícito limpia claims al desvincular dual (Auth no borra keys omitidas).
  await withDeadline(
    admin.auth().setCustomUserClaims(uid, {
      role: claims.role,
      staffRole: claims.staffRole ?? null,
      clienteId: claims.clienteId ?? null,
      dualAccess: claims.dualAccess === true,
      mustChangePassword: claims.mustChangePassword === true
    }),
    CALLABLE_IO_TIMEOUT_MS,
    'Auth'
  );
  return claims;
}

/** Callable: sincroniza claims del usuario autenticado desde AuthPerfiles. */
export const syncMyClaims = onCall(
  { ...callableCors, timeoutSeconds: SYNC_MY_CLAIMS_TIMEOUT_SECONDS },
  async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const claims = await syncClaimsForUid(request.auth.uid);
  return {
    success: true,
    role: claims.role,
    staffRole: claims.staffRole,
    clienteId: claims.clienteId,
    message: 'Claims sincronizados'
  };
});

/** Trigger: al cambiar AuthPerfiles, actualizar claims automáticamente. */
export const onAuthPerfilWrite = onValueWritten(
  '/Katzen/AuthPerfiles/{uid}',
  async (event) => {
    const uid = event.params.uid;
    await syncClaimsForUid(uid);
  }
);

/**
 * Spec 006 — al borrar un cliente se cierra su acceso al portal, sin importar quién lo borre.
 * La pantalla lo pide con `deactivatePortalClient`, que solo acepta administradores: con otro rol, o si la
 * llamada fallaba, el perfil quedaba activo.
 */
export const onClienteBaja = onValueWritten('/Katzen/Cliente/{clienteId}/activo', async (event) => {
  if (event.data.after.val() !== false || event.data.before.val() === false) return;
  const clienteId = event.params.clienteId;

  const cliente = (await db.ref(`Katzen/Cliente/${clienteId}`).once('value')).val() as Record<string, unknown> | null;
  const uid = String(cliente?.['authUid'] || '').trim();
  // Pudo reactivarse mientras llegaba el aviso.
  if (!uid || cliente?.['activo'] !== false) return;

  const perfilRef = db.ref(`Katzen/AuthPerfiles/${uid}`);
  const baja = bajaPortalAlBorrarCliente((await perfilRef.once('value')).val() as PerfilPortal | null, clienteId);
  if (baja.tipo === 'nada') return;

  await perfilRef.update(baja.cambios);
  try {
    if (baja.tipo === 'cerrar') await admin.auth().updateUser(uid, { disabled: true });
    await syncClaimsForUid(uid);
    await admin.auth().revokeRefreshTokens(uid);
  } catch (err: unknown) {
    if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
  }
  await db.ref('Katzen/PortalProvisionLog').push({
    action: 'deactivate',
    clienteId,
    uid,
    createdAt: new Date().toISOString(),
    createdBy: 'onClienteBaja'
  });
});

interface ProvisionStaffInput {
  email: string;
  password: string;
  nombre: string;
  telefono: string;
  perfil: string;
}

/** Callable (solo admin): crea Auth + AuthPerfiles + Usuarios con el mismo uid. */
export const provisionStaffUser = onCall(callableCors, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerAdmin = await isCallerAdmin(request.auth.uid, request.auth.token);
  if (!callerAdmin) {
    throw new HttpsError('permission-denied', 'Solo administradores pueden crear usuarios.');
  }

  const data = request.data as ProvisionStaffInput;
  const email = String(data.email || '').trim().toLowerCase();
  const password = String(data.password || '');
  const nombre = String(data.nombre || '').trim();
  const telefono = String(data.telefono || '').trim();
  const perfilOperativo = String(data.perfil || 'doctor').toLowerCase();

  if (!email || !password || password.length < 8) {
    throw new HttpsError('invalid-argument', 'Email y contraseña (mín. 8 caracteres) son requeridos.');
  }
  if (!nombre || !telefono) {
    throw new HttpsError('invalid-argument', 'Nombre y teléfono son requeridos.');
  }

  const staffRole = mapUsuarioPerfilToStaffRole(perfilOperativo);
  const timestamp = new Date().toISOString();

  let userRecord: admin.auth.UserRecord;
  try {
    userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: nombre,
      disabled: false
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'No se pudo crear la cuenta Auth';
    throw new HttpsError('already-exists', message);
  }

  const uid = userRecord.uid;

  const authPerfil: AuthPerfil = {
    authUid: uid,
    email,
    role: 'staff',
    roles: ['staff'],
    staffRole,
    activo: true
  };

  const usuario = {
    id: uid,
    authUid: uid,
    nombre,
    correo: email,
    telefono,
    perfil: perfilOperativo,
    staffRole,
    activo: true,
    fecha_registro: timestamp,
    created_by: request.auth.uid
  };

  await db.ref(`Katzen/AuthPerfiles/${uid}`).set(authPerfil);
  await db.ref(`Katzen/Usuarios/${uid}`).set(usuario);

  const claims = await syncClaimsForUid(uid);

  return {
    success: true,
    uid,
    email,
    staffRole: claims.staffRole,
    message: 'Usuario staff provisionado correctamente'
  };
});

interface UpdateStaffInput {
  uid: string;
  nombre?: string;
  telefono?: string;
  perfil?: string;
  activo?: boolean;
  email?: string;
}

/** Callable (solo admin): actualiza Usuarios + AuthPerfiles y re-sincroniza claims. */
export const updateStaffUser = onCall(callableCors, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerAdmin = await isCallerAdmin(request.auth.uid, request.auth.token);
  if (!callerAdmin) {
    throw new HttpsError('permission-denied', 'Solo administradores pueden editar usuarios.');
  }

  const data = request.data as UpdateStaffInput;
  const uid = String(data.uid || '').trim();
  if (!uid) {
    throw new HttpsError('invalid-argument', 'uid es requerido.');
  }

  const usuarioSnap = await db.ref(`Katzen/Usuarios/${uid}`).once('value');
  if (!usuarioSnap.exists()) {
    throw new HttpsError('not-found', 'Usuario no encontrado.');
  }

  const usuarioActual = (usuarioSnap.val() || {}) as {
    perfil?: string;
    correo?: string;
    email?: string;
  };
  const perfilOperativo = data.perfil
    ? String(data.perfil).toLowerCase()
    : String(usuarioActual.perfil || 'doctor').toLowerCase();
  const staffRole = mapUsuarioPerfilToStaffRole(perfilOperativo);

  const usuarioUpdates: Record<string, unknown> = {
    staffRole,
    updated_at: new Date().toISOString(),
    updated_by: request.auth.uid
  };
  if (data.nombre !== undefined) usuarioUpdates.nombre = String(data.nombre).trim();
  if (data.telefono !== undefined) usuarioUpdates.telefono = String(data.telefono).trim();
  if (data.perfil !== undefined) usuarioUpdates.perfil = perfilOperativo;
  if (data.activo !== undefined) usuarioUpdates.activo = !!data.activo;
  if (data.email !== undefined) usuarioUpdates.correo = String(data.email).trim().toLowerCase();

  // No forzar activo:true en AuthPerfiles si el caller no envió `activo` (evita reactivar al editar nombre).
  const authPerfilUpdates: Record<string, unknown> = { staffRole };
  if (data.activo !== undefined) authPerfilUpdates.activo = !!data.activo;
  if (data.email !== undefined) authPerfilUpdates.email = String(data.email).trim().toLowerCase();

  await db.ref(`Katzen/Usuarios/${uid}`).update(usuarioUpdates);

  const authPerfilRef = db.ref(`Katzen/AuthPerfiles/${uid}`);
  const authPerfilSnap = await authPerfilRef.once('value');
  if (authPerfilSnap.exists()) {
    await authPerfilRef.update(authPerfilUpdates);
  } else {
    // Personal legacy solo en Usuarios: crear AuthPerfiles mínimo al editar/borrar.
    const emailFallback = String(usuarioActual.correo || usuarioActual.email || '').trim().toLowerCase();
    await authPerfilRef.set({
      authUid: uid,
      email: data.email !== undefined ? String(data.email).trim().toLowerCase() : emailFallback || null,
      role: 'staff',
      roles: ['staff'],
      staffRole,
      activo: data.activo !== undefined ? !!data.activo : true
    });
  }

  // Auth puede no existir (UID de RTDB legacy). RTDB ya quedó; no tumbar el flujo.
  let authUserExists = true;
  try {
    if (data.email !== undefined) {
      await admin.auth().updateUser(uid, { email: String(data.email).trim().toLowerCase() });
    }
    if (data.activo === false) {
      await admin.auth().updateUser(uid, { disabled: true });
    } else if (data.activo === true) {
      await admin.auth().updateUser(uid, { disabled: false });
    }
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === 'auth/user-not-found') {
      authUserExists = false;
      console.warn('[updateStaffUser] Auth user-not-found; RTDB actualizado', { uid });
    } else {
      const message = err instanceof Error ? err.message : 'No se pudo actualizar la cuenta Auth';
      throw new HttpsError('internal', message);
    }
  }

  let claims: StaffClaims = { role: 'none' };
  if (authUserExists) {
    try {
      if (data.activo === false) {
        await admin.auth().revokeRefreshTokens(uid).catch((revokeErr: unknown) => {
          console.error('[updateStaffUser] revokeRefreshTokens falló', {
            uid,
            error: revokeErr instanceof Error ? revokeErr.message : revokeErr
          });
        });
      }
      claims = await syncClaimsForUid(uid);
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (code !== 'auth/user-not-found') {
        const message = err instanceof Error ? err.message : 'No se pudieron sincronizar claims';
        throw new HttpsError('internal', message);
      }
      authUserExists = false;
    }
  }

  return {
    success: true,
    uid,
    staffRole: claims.staffRole,
    authUserExists,
    message: authUserExists
      ? 'Usuario actualizado'
      : 'Usuario actualizado en la clínica (no tenía cuenta Auth; no podrá iniciar sesión).'
  };
});

interface LinkStaffPortalInput {
  staffUid: string;
  clienteId: string;
}

/**
 * Callable (solo admin): vincula un Cliente existente a un staff (perfil dual).
 * Misma cuenta Auth → admin + portal. No crea Auth nuevo ni envía password.
 */
export const linkStaffPortalCliente = onCall(callableCors, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerAdmin = await isCallerAdmin(request.auth.uid, request.auth.token);
  if (!callerAdmin) {
    throw new HttpsError('permission-denied', 'Solo administradores pueden vincular portal dual.');
  }

  const data = request.data as LinkStaffPortalInput;
  const staffUid = String(data?.staffUid || '').trim();
  const clienteId = String(data?.clienteId || '').trim();
  if (!staffUid || !clienteId) {
    throw new HttpsError('invalid-argument', 'staffUid y clienteId son requeridos.');
  }

  const usuarioSnap = await db.ref(`Katzen/Usuarios/${staffUid}`).once('value');
  if (!usuarioSnap.exists()) {
    throw new HttpsError('not-found', 'Personal staff no encontrado.');
  }
  if (usuarioSnap.val()?.activo === false) {
    throw new HttpsError('failed-precondition', 'El personal staff está inactivo.');
  }

  const perfilSnap = await db.ref(`Katzen/AuthPerfiles/${staffUid}`).once('value');
  const perfilExistente = (perfilSnap.val() || {}) as AuthPerfil;
  if (perfilSnap.exists() && perfilExistente.activo === false) {
    throw new HttpsError('failed-precondition', 'El perfil de acceso del staff está inactivo.');
  }

  const cliente = await loadCliente(clienteId);
  if (cliente['activo'] === false) {
    throw new HttpsError('failed-precondition', 'El cliente está inactivo.');
  }

  const existingAuthUid = String(cliente['authUid'] || '').trim();
  if (existingAuthUid && existingAuthUid !== staffUid) {
    throw new HttpsError(
      'already-exists',
      'Este cliente ya está vinculado a otra cuenta. Desactiva ese portal antes de vincular dual.'
    );
  }

  // Otro AuthPerfil no debe apuntar al mismo clienteId
  const allPerfiles = await db.ref('Katzen/AuthPerfiles').once('value');
  const perfilesVal = allPerfiles.val() as Record<string, AuthPerfil> | null;
  if (perfilesVal) {
    for (const [uid, p] of Object.entries(perfilesVal)) {
      if (uid === staffUid) continue;
      if (p?.clienteId === clienteId && p.activo !== false) {
        throw new HttpsError(
          'already-exists',
          'Otro perfil de acceso ya usa este cliente. Revisa AuthPerfiles.'
        );
      }
    }
  }

  const email =
    String(perfilExistente.email || usuarioSnap.val()?.correo || '').trim().toLowerCase() ||
    correoClienteValido(cliente['correo']);

  const staffRole =
    perfilExistente.staffRole ||
    mapUsuarioPerfilToStaffRole(String(usuarioSnap.val()?.perfil || 'doctor'));

  const timestamp = new Date().toISOString();
  const authPerfilUpdates: AuthPerfil = {
    authUid: staffUid,
    email: email || undefined,
    role: 'dual',
    roles: ['staff', 'client'],
    staffRole,
    clienteId,
    activo: true
  };

  await db.ref(`Katzen/AuthPerfiles/${staffUid}`).update(authPerfilUpdates);
  await db.ref(`Katzen/Cliente/${clienteId}`).update({
    authUid: staffUid,
    portalActivo: true,
    portalLinkedAt: timestamp,
    portalLinkedBy: request.auth.uid,
    portalEmail: email || correoClienteValido(cliente['correo']) || null
  });

  const claims = await syncClaimsForUid(staffUid);

  await db.ref('Katzen/PortalProvisionLog').push({
    action: 'link_staff_dual',
    clienteId,
    uid: staffUid,
    email: email || null,
    emailSent: false,
    createdAt: timestamp,
    createdBy: request.auth.uid
  });

  return {
    success: true,
    uid: staffUid,
    clienteId,
    dualAccess: claims.dualAccess === true,
    message: 'Perfil dual vinculado. El personal puede entrar al portal con la misma cuenta.'
  };
});

interface UnlinkStaffPortalInput {
  staffUid: string;
}

/** Admin: quita vínculo dual (staff vuelve a solo clínica; no borra Auth ni Cliente). Spec 015. */
export const unlinkStaffPortalCliente = onCall(callableCors, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerAdmin = await isCallerAdmin(request.auth.uid, request.auth.token);
  if (!callerAdmin) {
    throw new HttpsError('permission-denied', 'Solo administradores pueden desvincular portal dual.');
  }

  const staffUid = String((request.data as UnlinkStaffPortalInput)?.staffUid || '').trim();
  if (!staffUid) {
    throw new HttpsError('invalid-argument', 'staffUid es requerido.');
  }

  const usuarioSnap = await db.ref(`Katzen/Usuarios/${staffUid}`).once('value');
  if (!usuarioSnap.exists()) {
    throw new HttpsError('not-found', 'Personal staff no encontrado.');
  }

  const perfilSnap = await db.ref(`Katzen/AuthPerfiles/${staffUid}`).once('value');
  if (!perfilSnap.exists()) {
    throw new HttpsError('not-found', 'Perfil de acceso no encontrado.');
  }

  const perfil = (perfilSnap.val() || {}) as AuthPerfil;
  const clienteId = String(perfil.clienteId || '').trim();
  const isDual =
    perfil.role === 'dual' ||
    (Array.isArray(perfil.roles) &&
      perfil.roles.map((r) => String(r).toLowerCase()).includes('client') &&
      !!clienteId);

  if (!isDual) {
    throw new HttpsError('failed-precondition', 'Este personal no tiene perfil dual activo.');
  }

  const staffRole =
    perfil.staffRole ||
    mapUsuarioPerfilToStaffRole(String(usuarioSnap.val()?.perfil || 'doctor'));

  const timestamp = new Date().toISOString();

  await db.ref(`Katzen/AuthPerfiles/${staffUid}`).update({
    role: 'staff',
    roles: ['staff'],
    staffRole,
    clienteId: null,
    activo: true
  });

  if (clienteId) {
    const clienteSnap = await db.ref(`Katzen/Cliente/${clienteId}`).once('value');
    if (clienteSnap.exists()) {
      const authUid = String(clienteSnap.val()?.authUid || '').trim();
      if (!authUid || authUid === staffUid) {
        await db.ref(`Katzen/Cliente/${clienteId}`).update({
          authUid: null,
          portalActivo: false,
          portalUnlinkedAt: timestamp,
          portalUnlinkedBy: request.auth.uid
        });
      }
    }
  }

  const claims = await syncClaimsForUid(staffUid);

  await db.ref('Katzen/PortalProvisionLog').push({
    action: 'unlink_staff_dual',
    clienteId: clienteId || null,
    uid: staffUid,
    emailSent: false,
    createdAt: timestamp,
    createdBy: request.auth.uid
  });

  return {
    success: true,
    uid: staffUid,
    clienteId: clienteId || null,
    dualAccess: claims.dualAccess === true,
    message: 'Portal desvinculado. El personal conserva acceso al panel admin.'
  };
});

interface ProvisionPortalClientInput {
  clienteId: string;
}

async function loadCliente(clienteId: string): Promise<Record<string, unknown>> {
  const snap = await db.ref(`Katzen/Cliente/${clienteId}`).once('value');
  if (!snap.exists()) {
    throw new HttpsError('not-found', 'Cliente no encontrado.');
  }
  return { id: clienteId, ...(snap.val() as Record<string, unknown>) };
}

function clienteNombre(cliente: Record<string, unknown>): string {
  return [cliente['nombre'], cliente['apellidoPaterno'], cliente['apellidoMaterno']]
    .filter(Boolean)
    .join(' ')
    .trim() || 'Cliente';
}

function correoClienteValido(raw: unknown): string {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return '';
  if (v === 'n/p' || v === 'n/a') return '';
  if (v.includes('no proporcionado') || v.includes('sin email') || v.includes('sin correo')) {
    return '';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
    return '';
  }
  return v;
}

async function assertClienteProvisionable(
  cliente: Record<string, unknown>,
  email: string
): Promise<void> {
  if (cliente['activo'] === false) {
    throw new HttpsError('failed-precondition', 'El cliente está inactivo.');
  }
  if (cliente['authUid'] && cliente['portalActivo'] === true) {
    throw new HttpsError('already-exists', 'Este cliente ya tiene acceso al portal.');
  }

  const dupSnap = await db.ref('Katzen/Cliente')
    .orderByChild('correo')
    .equalTo(email)
    .once('value');
  const dupVal = dupSnap.val() as Record<string, Record<string, unknown>> | null;
  if (dupVal) {
    for (const [otherId, other] of Object.entries(dupVal)) {
      if (
        otherId !== String(cliente['id']) &&
        other.activo !== false &&
        other.authUid &&
        other.portalActivo === true
      ) {
        throw new HttpsError('already-exists', 'Ya existe otro cliente activo con este correo en el portal.');
      }
    }
  }

  try {
    const existing = await admin.auth().getUserByEmail(email);
    const linkedAuthUid = String(cliente['authUid'] || '');
    if (existing.uid !== linkedAuthUid) {
      throw new HttpsError('already-exists', 'Este correo ya está registrado en otra cuenta.');
    }
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code !== 'auth/user-not-found') {
      if (err instanceof HttpsError) throw err;
      const message = err instanceof Error ? err.message : 'No se pudo validar el correo.';
      throw new HttpsError('internal', message);
    }
  }
}

/** Callable (staff): crea acceso portal para un cliente existente. */
export const provisionPortalClient = onCall({ ...callableCors, ...portalMailSecrets }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerStaff = await isCallerStaff(request.auth.uid, request.auth.token);
  if (!callerStaff) {
    throw new HttpsError('permission-denied', 'Solo el personal de la clínica puede activar el portal de clientes.');
  }

  const clienteId = String((request.data as ProvisionPortalClientInput)?.clienteId || '').trim();
  if (!clienteId) {
    throw new HttpsError('invalid-argument', 'clienteId es requerido.');
  }

  const cliente = await loadCliente(clienteId);
  const email = correoClienteValido(cliente['correo']);
  if (!email) {
    throw new HttpsError('failed-precondition', 'El cliente no tiene correo válido. Agrégalo en Clientes primero.');
  }

  await assertClienteProvisionable(cliente, email);

  const password = generateSecurePassword(16);
  const timestamp = new Date().toISOString();
  const nombre = clienteNombre(cliente);
  let uid = String(cliente['authUid'] || '');
  let createdNewAuth = false;

  try {
    if (uid) {
      await admin.auth().updateUser(uid, {
        email,
        password,
        disabled: false,
        displayName: nombre
      });
    } else {
      const userRecord = await admin.auth().createUser({
        email,
        password,
        displayName: nombre,
        disabled: false
      });
      uid = userRecord.uid;
      createdNewAuth = true;
    }

    const authPerfil: AuthPerfil = {
      authUid: uid,
      email,
      role: 'client',
      roles: ['client'],
      clienteId,
      activo: true,
      mustChangePassword: true
    };

    await db.ref(`Katzen/AuthPerfiles/${uid}`).set(authPerfil);
    await db.ref(`Katzen/Cliente/${clienteId}`).update({
      authUid: uid,
      portalActivo: true,
      portalProvisionedAt: timestamp,
      portalProvisionedBy: request.auth.uid,
      portalEmail: email,
      mustChangePassword: true
    });

    await syncClaimsForUid(uid);

    const mail = await sendPortalWelcomeEmail({ to: email, nombre, password });

    await db.ref(`Katzen/PortalProvisionLog`).push({
      action: 'provision',
      clienteId,
      uid,
      email,
      emailSent: mail.sent,
      emailReason: mail.reason || null,
      createdAt: timestamp,
      createdBy: request.auth.uid
    });

    return {
      success: true,
      uid,
      clienteId,
      email,
      emailSent: mail.sent,
      message: mail.sent
        ? 'Portal activado. El cliente recibirá un correo con su contraseña temporal.'
        : `Portal activado, pero el correo no se envió. ${
            mail.reason ||
            'Sin dominio propio Resend solo entrega al email de tu cuenta Resend. La cuenta sí quedó creada.'
          }`
    };
  } catch (err: unknown) {
    if (createdNewAuth && uid) {
      await admin.auth().deleteUser(uid).catch(() => undefined);
    }
    if (err instanceof HttpsError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : 'No se pudo activar el portal.';
    throw new HttpsError('internal', message);
  }
});

interface PortalClienteActionInput {
  clienteId: string;
}

/** Callable (solo admin): desactiva acceso al portal sin borrar datos del cliente. */
export const deactivatePortalClient = onCall(callableCors, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerAdmin = await isCallerAdmin(request.auth.uid, request.auth.token);
  if (!callerAdmin) {
    throw new HttpsError('permission-denied', 'Solo administradores pueden desactivar el portal.');
  }

  const clienteId = String((request.data as PortalClienteActionInput)?.clienteId || '').trim();
  if (!clienteId) {
    throw new HttpsError('invalid-argument', 'clienteId es requerido.');
  }

  try {
    const cliente = await loadCliente(clienteId);
    const uid = String(cliente['authUid'] || '');
    if (!uid) {
      throw new HttpsError('failed-precondition', 'Este cliente no tiene cuenta de portal.');
    }

    const timestamp = new Date().toISOString();

    await db.ref(`Katzen/Cliente/${clienteId}`).update({
      portalActivo: false,
      portalDeactivatedAt: timestamp,
      portalDeactivatedBy: request.auth.uid
    });

    await db.ref(`Katzen/AuthPerfiles/${uid}`).update({ activo: false });

    let authUserExists = true;
    try {
      await admin.auth().updateUser(uid, { disabled: true });
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (code === 'auth/user-not-found') {
        authUserExists = false;
      } else {
        throw err;
      }
    }

    // Revocación inmediata (decisión #18). Si falla: Auth permanece disabled; sin rollback RTDB.
    if (authUserExists) {
      try {
        await admin.auth().revokeRefreshTokens(uid);
      } catch (revokeErr: unknown) {
        console.error('[deactivatePortalClient] revokeRefreshTokens falló; Auth permanece disabled', {
          uid,
          clienteId,
          error: revokeErr instanceof Error ? revokeErr.message : revokeErr
        });
        // Claims + audit ya reflejan desactivación; no revertir disabled.
        await syncClaimsForUid(uid).catch((syncErr: unknown) => {
          console.error('[deactivatePortalClient] syncClaims tras revoke fallido', syncErr);
        });
        await db.ref(`Katzen/PortalProvisionLog`).push({
          action: 'deactivate',
          clienteId,
          uid,
          createdAt: timestamp,
          createdBy: request.auth.uid,
          revokeRefreshTokensFailed: true
        }).catch(() => undefined);
        throw new HttpsError(
          'failed-precondition',
          'El portal quedó desactivado, pero no se pudieron revocar las sesiones activas. Reintenta o contacta soporte.'
        );
      }
    }

    await syncClaimsForUid(uid);

    await db.ref(`Katzen/PortalProvisionLog`).push({
      action: 'deactivate',
      clienteId,
      uid,
      createdAt: timestamp,
      createdBy: request.auth.uid
    });

    return { success: true, message: 'Acceso al portal desactivado.' };
  } catch (err: unknown) {
    if (err instanceof HttpsError) throw err;
    const message = err instanceof Error ? err.message : 'No se pudo desactivar el portal.';
    throw new HttpsError('internal', message);
  }
});

/** Callable (solo admin): nueva contraseña temporal + correo. */
export const resendPortalClientAccess = onCall({ ...callableCors, ...portalMailSecrets }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const callerAdmin = await isCallerAdmin(request.auth.uid, request.auth.token);
  if (!callerAdmin) {
    throw new HttpsError('permission-denied', 'Solo administradores pueden reenviar acceso.');
  }

  const clienteId = String((request.data as PortalClienteActionInput)?.clienteId || '').trim();
  if (!clienteId) {
    throw new HttpsError('invalid-argument', 'clienteId es requerido.');
  }

  try {
    const cliente = await loadCliente(clienteId);
    const uid = String(cliente['authUid'] || '');
    const email =
      correoClienteValido(cliente['correo']) || correoClienteValido(cliente['portalEmail']);

    if (!uid) {
      throw new HttpsError('failed-precondition', 'Este cliente no tiene cuenta de portal configurada.');
    }
    if (!email) {
      throw new HttpsError('failed-precondition', 'El cliente no tiene correo válido para reenviar acceso.');
    }

    try {
      await admin.auth().getUser(uid);
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (code === 'auth/user-not-found') {
        throw new HttpsError(
          'failed-precondition',
          'La cuenta Auth del cliente no existe. Vuelve a activar el portal desde Pendientes.'
        );
      }
      throw err;
    }

    const password = generateSecurePassword(16);
    const nombre = clienteNombre(cliente);
    const timestamp = new Date().toISOString();

    await admin.auth().updateUser(uid, { password, disabled: false, email });
    await db.ref(`Katzen/AuthPerfiles/${uid}`).update({ activo: true, mustChangePassword: true, email });
    await db.ref(`Katzen/Cliente/${clienteId}`).update({
      portalActivo: true,
      mustChangePassword: true,
      portalAccessResentAt: timestamp
    });
    await syncClaimsForUid(uid);

    const mail = await sendPortalWelcomeEmail({ to: email, nombre, password });

    await db.ref(`Katzen/PortalProvisionLog`).push({
      action: 'resend',
      clienteId,
      uid,
      email,
      emailSent: mail.sent,
      emailReason: mail.reason || null,
      createdAt: timestamp,
      createdBy: request.auth.uid
    });

    return {
      success: true,
      emailSent: mail.sent,
      message: mail.sent
        ? 'Se envió un nuevo correo con contraseña temporal.'
        : `Contraseña actualizada en Auth, pero el correo no salió. ${
            mail.reason ||
            'Sin dominio propio Resend solo entrega al email de tu cuenta Resend (no a @example.com ni clientes arbitrarios). Verifica dominio o prueba con el correo de tu cuenta Resend.'
          }`
    };
  } catch (err: unknown) {
    if (err instanceof HttpsError) throw err;
    const message = err instanceof Error ? err.message : 'No se pudo reenviar el acceso al portal.';
    throw new HttpsError('internal', message);
  }
});

/** Callable: quita obligación de cambio de contraseña tras actualizarla en el portal. */
export const clearMustChangePassword = onCall(callableCors, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');
  }

  const uid = request.auth.uid;
  await db.ref(`Katzen/AuthPerfiles/${uid}`).update({ mustChangePassword: false });

  const perfilSnap = await db.ref(`Katzen/AuthPerfiles/${uid}`).once('value');
  const perfil = (perfilSnap.val() || null) as AuthPerfil | null;
  const clienteId = perfil?.clienteId;
  if (clienteId) {
    await db.ref(`Katzen/Cliente/${clienteId}`).update({ mustChangePassword: false });
  }

  await syncClaimsForUid(uid);
  return { success: true, message: 'Contraseña actualizada.' };
});

interface RegisterPortalOwnerInput {
  nombre?: string;
  apellidoPaterno?: string;
  correo?: string;
  telefono?: string;
  nombreMascota?: string;
  acceptPrivacy?: boolean;
  /** Ola 3: id sugerido tras confirmación UI; el servidor revalida teléfono. */
  confirmClienteId?: string;
  /** Ola 3: dueño rechazó la ficha sugerida → alta nueva. */
  skipPhoneMatch?: boolean;
}

const REGISTER_RATE_MAX_IP = 5;
const REGISTER_RATE_WINDOW_MS = 60 * 60 * 1000; // 1 h
const REGISTER_RATE_MAX_EMAIL = 3;

/**
 * Spec 047: Cliente clínico sin portal usable, mismo correo normalizado.
 * Preferir ficha con expediente / más datos; no tocar los que ya tienen portal activo.
 */
async function findClienteLinkableByEmail(
  email: string
): Promise<{ id: string; cliente: Record<string, unknown> } | null> {
  const snap = await db.ref('Katzen/Cliente').orderByChild('correo').equalTo(email).once('value');
  const val = snap.val() as Record<string, Record<string, unknown>> | null;
  if (!val) {
    return null;
  }

  const candidates: Array<{ id: string; cliente: Record<string, unknown>; score: number }> = [];
  for (const [id, cliente] of Object.entries(val)) {
    if (!cliente || typeof cliente !== 'object') continue;
    if (cliente['activo'] === false) continue;
    if (cliente['portalActivo'] === true && cliente['authUid']) continue;
    const correoNorm = correoClienteValido(cliente['correo']);
    const portalMailNorm = correoClienteValido(cliente['portalEmail']);
    if (correoNorm !== email && portalMailNorm !== email) continue;

    let score = 0;
    if (String(cliente['expediente'] || '').trim()) score += 3;
    if (String(cliente['telefono'] || '').trim()) score += 1;
    if (String(cliente['direccion'] || cliente['calle'] || '').trim()) score += 1;
    candidates.push({ id, cliente: { ...cliente, id }, score });
  }

  if (!candidates.length) {
    return null;
  }
  candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { id: candidates[0].id, cliente: candidates[0].cliente };
}

type ClienteLinkTarget = { id: string; cliente: Record<string, unknown> };

/** Ola 3: candidatos linkables con el mismo teléfono MX (10 dígitos). */
async function findClientesLinkableByPhone(phone10: string): Promise<ClienteLinkTarget[]> {
  const snap = await db.ref('Katzen/Cliente').once('value');
  const val = snap.val() as Record<string, Record<string, unknown>> | null;
  if (!val) {
    return [];
  }
  const out: ClienteLinkTarget[] = [];
  for (const [id, cliente] of Object.entries(val)) {
    if (!isClienteLinkableForPortal(cliente)) continue;
    const stored =
      normalizeMxPhone(cliente['telefono']) || normalizeMxPhone(cliente['telefonoNorm']);
    if (stored === phone10) {
      out.push({ id, cliente: { ...cliente, id } });
    }
  }
  return out;
}

async function petNamesForCliente(clienteId: string): Promise<string[]> {
  const names = new Map<string, string>();
  const mergeSnap = (snap: admin.database.DataSnapshot) => {
    const val = snap.val() as Record<string, Record<string, unknown>> | null;
    if (!val) return;
    for (const [mid, mascota] of Object.entries(val)) {
      if (!mascota || mascota['activo'] === false) continue;
      if (!mascotaPerteneceACliente(mascota, clienteId)) continue;
      const nombre = String(mascota['nombre'] || '').trim();
      if (nombre) names.set(mid, nombre);
    }
  };
  const byIdCliente = await db.ref('Katzen/Mascota').orderByChild('idCliente').equalTo(clienteId).once('value');
  const byClienteId = await db.ref('Katzen/Mascota').orderByChild('cliente_id').equalTo(clienteId).once('value');
  mergeSnap(byIdCliente);
  mergeSnap(byClienteId);
  return [...names.values()];
}

async function loadClienteLinkableById(clienteId: string): Promise<ClienteLinkTarget> {
  const snap = await db.ref(`Katzen/Cliente/${clienteId}`).once('value');
  if (!snap.exists()) {
    throw new HttpsError('not-found', 'No encontramos esa ficha. Contacta a la clínica.');
  }
  const cliente = snap.val() as Record<string, unknown>;
  if (!isClienteLinkableForPortal(cliente)) {
    throw new HttpsError(
      'already-exists',
      'Esa ficha ya tiene portal o no está disponible. Inicia sesión o contacta a la clínica.'
    );
  }
  return { id: clienteId, cliente: { ...cliente, id: clienteId } };
}

async function attachPetNames(candidates: ClienteLinkTarget[]): Promise<PhoneMatchCandidate[]> {
  const out: PhoneMatchCandidate[] = [];
  for (const c of candidates) {
    const petNames = await petNamesForCliente(c.id);
    out.push({ id: c.id, petNames });
  }
  return out;
}

function clipStr(value: unknown, max: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, max);
}

function rateKey(prefix: string, raw: string): string {
  const hash = crypto.createHash('sha256').update(`${prefix}:${raw}`).digest('hex').slice(0, 32);
  return `${prefix}_${hash}`;
}

async function assertRegisterRateLimit(ip: string, email: string): Promise<void> {
  const now = Date.now();
  const checks: Array<{ key: string; max: number }> = [
    { key: rateKey('ip', ip || 'unknown'), max: REGISTER_RATE_MAX_IP },
    { key: rateKey('email', email), max: REGISTER_RATE_MAX_EMAIL }
  ];

  for (const { key, max } of checks) {
    const ref = db.ref(`Katzen/PortalRegistroRate/${key}`);
    const snap = await ref.once('value');
    const data = (snap.val() || {}) as { count?: number; windowStart?: string };
    const windowStart = data.windowStart ? Date.parse(data.windowStart) : 0;
    let count = Number(data.count || 0);

    if (!windowStart || now - windowStart > REGISTER_RATE_WINDOW_MS) {
      count = 0;
      await ref.set({ count: 1, windowStart: new Date(now).toISOString() });
      continue;
    }

    if (count >= max) {
      throw new HttpsError(
        'resource-exhausted',
        'Demasiados intentos de registro. Espera un momento e inténtalo de nuevo.'
      );
    }
    await ref.update({ count: count + 1 });
  }
}

/**
 * Callable pública: self-registro dueño desde landing.
 * Spec 047 ola 2: si ya existe Cliente clínico con el mismo correo y sin portal usable,
 * vincula Auth a esa ficha (no crea dueño duplicado).
 * Spec 047 ola 3: match por teléfono MX → sugerencia + confirmación (nunca auto-vínculo).
 * Password nunca retornada; exige Resend.
 */
export const registerPortalOwner = onCall(
  { ...callableCors, ...portalMailSecrets },
  async (request) => {
  if (request.auth?.uid) {
    // Evitar que staff cree “self-reg” accidental; usar alta admin.
    const tokenRole = String(request.auth.token?.role || '').toLowerCase();
    if (tokenRole === 'staff') {
      throw new HttpsError(
        'failed-precondition',
        'El personal debe dar de alta clientes desde el panel admin.'
      );
    }
  }

  if (!isPortalMailConfigured()) {
    throw new HttpsError(
      'failed-precondition',
      'El registro en línea no está disponible: falta configurar el envío de correo (RESEND_API_KEY / modo prueba Resend). Contacta a la clínica.'
    );
  }

  const data = (request.data || {}) as RegisterPortalOwnerInput;
  const nombre = clipStr(data.nombre, 80);
  const apellidoPaterno = clipStr(data.apellidoPaterno, 60);
  const telefono = clipStr(data.telefono, 20);
  const nombreMascota = clipStr(data.nombreMascota, 80);
  const confirmClienteId = clipStr(data.confirmClienteId, 128);
  const skipPhoneMatch = data.skipPhoneMatch === true;
  const email = correoClienteValido(data.correo);
  const acceptPrivacy = data.acceptPrivacy === true;

  if (nombre.length < 2) {
    throw new HttpsError('invalid-argument', 'Ingresa tu nombre (mínimo 2 caracteres).');
  }
  if (!email) {
    throw new HttpsError('invalid-argument', 'Ingresa un correo electrónico válido.');
  }
  if (!acceptPrivacy) {
    throw new HttpsError('invalid-argument', 'Debes aceptar el aviso de privacidad para registrarte.');
  }
  if (telefono && !/^\+?[0-9\s\-()]{7,20}$/.test(telefono)) {
    throw new HttpsError('invalid-argument', 'Teléfono inválido.');
  }

  const rawRequest = request.rawRequest as { ip?: string; headers?: Record<string, string | string[] | undefined> };
  const forwarded = rawRequest?.headers?.['x-forwarded-for'];
  const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '').split(',')[0];
  const ip = String(rawRequest?.ip || forwardedIp || 'unknown').trim();

  await assertRegisterRateLimit(ip, email);

  // Correo ya en Auth
  try {
    await admin.auth().getUserByEmail(email);
    throw new HttpsError('already-exists', 'Este correo ya tiene una cuenta. Inicia sesión o recupera tu acceso con la clínica.');
  } catch (err: unknown) {
    if (err instanceof HttpsError) throw err;
    const code = (err as { code?: string }).code;
    if (code !== 'auth/user-not-found') {
      const message = err instanceof Error ? err.message : 'No se pudo validar el correo.';
      throw new HttpsError('internal', message);
    }
  }

  const linkTargetEmail = await findClienteLinkableByEmail(email);
  if (!linkTargetEmail) {
    // Otro cliente activo con mismo correo + portal (sin candidato linkable)
    const dupSnap = await db.ref('Katzen/Cliente').orderByChild('correo').equalTo(email).once('value');
    const dupVal = dupSnap.val() as Record<string, Record<string, unknown>> | null;
    if (dupVal) {
      for (const other of Object.values(dupVal)) {
        if (other.activo !== false && other.portalActivo === true) {
          throw new HttpsError('already-exists', 'Ya existe un cliente con este correo en el portal.');
        }
      }
    }
  }

  let linkTarget: ClienteLinkTarget | null = linkTargetEmail;
  let matchKind: 'email' | 'phone' | 'new' = linkTargetEmail ? 'email' : 'new';
  const phone10 = normalizeMxPhone(telefono);

  if (!linkTargetEmail && !skipPhoneMatch) {
    if (confirmClienteId) {
      if (!phone10) {
        throw new HttpsError(
          'invalid-argument',
          'Para confirmar el vínculo indica el teléfono de tu ficha (10 dígitos México).'
        );
      }
      const confirmed = await loadClienteLinkableById(confirmClienteId);
      const clinicPhone =
        normalizeMxPhone(confirmed.cliente['telefono']) ||
        normalizeMxPhone(confirmed.cliente['telefonoNorm']);
      if (clinicPhone !== phone10) {
        throw new HttpsError(
          'failed-precondition',
          'No pudimos confirmar esa ficha con el teléfono indicado. Revisa el número o contacta a la clínica.'
        );
      }
      linkTarget = confirmed;
      matchKind = 'phone';
    } else if (phone10) {
      const candidates = await findClientesLinkableByPhone(phone10);
      const withPets = await attachPetNames(candidates);
      const decision = resolvePhoneMatch(withPets, nombreMascota);
      if (decision.kind === 'needs_pet_name') {
        return {
          success: false,
          needsPetName: true,
          matchKind: 'phone' as const,
          message:
            'Hay más de una ficha con este teléfono. Escribe el nombre de tu mascota para continuar (no vinculamos a ciegas).'
        };
      }
      if (decision.kind === 'ambiguous') {
        throw new HttpsError(
          'failed-precondition',
          'Hay varias fichas con esos datos. Contacta a la clínica para activar tu portal.'
        );
      }
      if (decision.kind === 'suggest') {
        const pets = (withPets.find(x => x.id === decision.clienteId)?.petNames ?? []).slice(0, 5);
        return {
          success: false,
          needsConfirmation: true,
          matchKind: 'phone' as const,
          suggestedClienteId: decision.clienteId,
          petNames: pets.map(n => n.slice(0, 40)),
          maskedPhone: maskMxPhone(phone10),
          message: buildPhoneConfirmMessage(pets, phone10)
        };
      }
    }
  }

  const linkedExisting = !!linkTarget;
  const clienteId = linkedExisting ? linkTarget!.id : crypto.randomUUID();
  const password = generateSecurePassword(16);
  const timestamp = new Date().toISOString();
  const displayName = linkedExisting
    ? clienteNombre(linkTarget!.cliente)
    : [nombre, apellidoPaterno].filter(Boolean).join(' ').trim();
  let uid = '';
  let createdAuth = false;
  let wroteNewCliente = false;
  let patchedExistingCliente = false;
  const prevPortalPatch: Record<string, unknown> | null = linkedExisting
    ? {
        authUid: linkTarget!.cliente['authUid'] ?? null,
        portalActivo: linkTarget!.cliente['portalActivo'] ?? null,
        portalProvisionedAt: linkTarget!.cliente['portalProvisionedAt'] ?? null,
        portalProvisionedBy: linkTarget!.cliente['portalProvisionedBy'] ?? null,
        portalEmail: linkTarget!.cliente['portalEmail'] ?? null,
        mustChangePassword: linkTarget!.cliente['mustChangePassword'] ?? null,
        portalLinkedFrom: linkTarget!.cliente['portalLinkedFrom'] ?? null,
        telefonoNorm: linkTarget!.cliente['telefonoNorm'] ?? null
      }
    : null;

  const linkedFrom =
    matchKind === 'phone'
      ? 'self_register_match_phone'
      : matchKind === 'email'
        ? 'self_register_match'
        : 'self_register_new';

  try {
    const userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: displayName || nombre,
      disabled: false
    });
    uid = userRecord.uid;
    createdAuth = true;

    if (linkedExisting) {
      const linkedBy = matchKind === 'phone' ? 'self_register_match_phone' : 'self_register_match';
      const updates: Record<string, unknown> = {
        authUid: uid,
        portalActivo: true,
        portalProvisionedAt: timestamp,
        portalProvisionedBy: linkedBy,
        portalEmail: email,
        mustChangePassword: true,
        portalLinkedFrom: linkedBy
      };
      const clinicEmail = correoClienteValido(linkTarget!.cliente['correo']);
      if (!clinicEmail || clinicEmail === email) {
        updates['correo'] = email;
      }
      const telClinic = String(linkTarget!.cliente['telefono'] || '').trim();
      if ((!telClinic || telClinic.toLowerCase() === 'n/p') && telefono) {
        updates['telefono'] = telefono;
      }
      const telNorm =
        phone10 ||
        normalizeMxPhone(linkTarget!.cliente['telefono']) ||
        normalizeMxPhone(linkTarget!.cliente['telefonoNorm']);
      if (telNorm) {
        updates['telefonoNorm'] = telNorm;
      }
      await db.ref(`Katzen/Cliente/${clienteId}`).update(updates);
      patchedExistingCliente = true;
    } else {
      const clientePayload: Record<string, unknown> = {
        id: clienteId,
        nombre,
        apellidoPaterno: apellidoPaterno || '',
        apellidoMaterno: '',
        correo: email,
        telefono: telefono || '',
        activo: true,
        fecha_registro: timestamp,
        authUid: uid,
        portalActivo: true,
        portalProvisionedAt: timestamp,
        portalProvisionedBy: 'self_register',
        portalEmail: email,
        mustChangePassword: true,
        origenRegistro: 'landing',
        portalLinkedFrom: 'self_register_new'
      };
      if (phone10) {
        clientePayload['telefonoNorm'] = phone10;
      }

      await db.ref(`Katzen/Cliente/${clienteId}`).set(clientePayload);
      wroteNewCliente = true;
    }

    const authPerfil: AuthPerfil = {
      authUid: uid,
      email,
      role: 'client',
      roles: ['client'],
      clienteId,
      activo: true,
      mustChangePassword: true
    };
    await db.ref(`Katzen/AuthPerfiles/${uid}`).set(authPerfil);
    await syncClaimsForUid(uid);

    const mail = await sendPortalWelcomeEmail(
      { to: email, nombre: displayName || nombre, password },
      { selfRegistered: true }
    );

    if (!mail.sent) {
      // Self-service exige correo; rollback Auth. Nunca borrar ficha clínica existente.
      await admin.auth().deleteUser(uid).catch(() => undefined);
      await db.ref(`Katzen/AuthPerfiles/${uid}`).remove().catch(() => undefined);
      if (wroteNewCliente) {
        await db.ref(`Katzen/Cliente/${clienteId}`).remove().catch(() => undefined);
      } else if (patchedExistingCliente && prevPortalPatch) {
        await db.ref(`Katzen/Cliente/${clienteId}`).update(prevPortalPatch).catch(() => undefined);
      }
      throw new HttpsError(
        'failed-precondition',
        mail.reason ||
          'No se pudo enviar el correo con tu acceso. Intenta más tarde o contacta a la clínica.'
      );
    }

    await db.ref(`Katzen/PortalProvisionLog`).push({
      action:
        linkedExisting
          ? matchKind === 'phone'
            ? 'self_register_link_phone'
            : 'self_register_link'
          : 'self_register',
      clienteId,
      uid,
      email,
      emailSent: true,
      linkedExisting,
      matchKind,
      createdAt: timestamp,
      createdBy: linkedExisting ? linkedFrom : 'self_register',
      ip: ip.slice(0, 64)
    });

    const successMessage =
      matchKind === 'phone'
        ? 'Confirmamos tu ficha por el teléfono de la clínica y la vinculamos a tu cuenta. Revisa tu correo para la contraseña temporal e inicia sesión en el portal.'
        : linkedExisting
          ? 'Encontramos tu ficha en la clínica y la vinculamos a tu cuenta. Revisa tu correo para la contraseña temporal e inicia sesión en el portal.'
          : 'Cuenta creada. Revisa tu correo para la contraseña temporal e inicia sesión en el portal.';

    return {
      success: true,
      clienteId,
      email,
      emailSent: true,
      linkedExisting,
      matchKind: linkedExisting ? matchKind : 'new',
      message: successMessage
    };
  } catch (err: unknown) {
    if (createdAuth && uid) {
      await admin.auth().deleteUser(uid).catch(() => undefined);
      await db.ref(`Katzen/AuthPerfiles/${uid}`).remove().catch(() => undefined);
    }
    if (wroteNewCliente) {
      await db.ref(`Katzen/Cliente/${clienteId}`).remove().catch(() => undefined);
    } else if (patchedExistingCliente && prevPortalPatch) {
      await db.ref(`Katzen/Cliente/${clienteId}`).update(prevPortalPatch).catch(() => undefined);
    }
    if (err instanceof HttpsError) throw err;
    const message = err instanceof Error ? err.message : 'No se pudo completar el registro.';
    throw new HttpsError('internal', message);
  }
});
