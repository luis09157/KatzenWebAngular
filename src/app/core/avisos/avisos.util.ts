/**
 * Spec 139 — cada mensaje dice QUÉ pasó: ya quedó, dato que corregir, aviso, sin conexión o falla del
 * sistema. Antes casi todo salía como «Error» rojo y la doctora no sabía si fue ella o el sistema.
 */
/** Error causado por un dato (stock insuficiente, código repetido…): el mensaje se muestra tal cual. */
export class ErrorDeDato extends Error {
  readonly esErrorDeDato = true;
  /** @param anotar además de mostrarse, queda en Diagnóstico (algo quedó a medias y hay que arreglarlo a mano). */
  constructor(
    mensaje: string,
    readonly anotar = false
  ) {
    super(mensaje);
    this.name = 'ErrorDeDato';
  }
}

/** Mensajes que el sistema ya lanza y que son de dato, no de falla. */
const PATRONES_DE_DATO = [
  /stock insuficiente/i,
  /ya existe un/i,
  /el costo debe ser menor/i,
  /la cantidad debe/i,
  /cantidad (inválida|invalida)/i,
  /no hay suficiente/i,
  /solo un supervisor/i,
];

const PATRONES_CONEXION = [
  /network/i,
  /offline/i,
  /unavailable/i,
  /failed to fetch/i,
  /timeout/i,
  /deadline-exceeded/i,
  /retry-limit-exceeded/i,
  /sin conexi/i,
];
const PATRONES_PERMISO = [/permission[_ ]denied/i, /permiso/i, /unauthorized/i, /unauthenticated/i];

/** Respuestas del servidor por algo que la persona puede corregir: traen el mensaje ya escrito en español. */
const CODIGOS_DE_DATO = ['invalid-argument', 'failed-precondition', 'already-exists', 'not-found', 'out-of-range'];

/** Firebase los manda en inglés. */
const MENSAJES_DE_DATO: Record<string, string> = {
  'auth/wrong-password': 'La contraseña actual no es correcta.',
  'auth/invalid-credential': 'La contraseña actual no es correcta.',
  'auth/invalid-login-credentials': 'La contraseña actual no es correcta.',
  'auth/weak-password': 'La contraseña es muy fácil. Usa al menos 8 caracteres.',
  'auth/invalid-email': 'El correo no está bien escrito.',
  'auth/email-already-in-use': 'Ese correo ya tiene una cuenta.',
  'auth/requires-recent-login': 'Por seguridad, cierra sesión, vuelve a entrar e intenta de nuevo.',
  'auth/too-many-requests': 'Fueron muchos intentos seguidos. Espera unos minutos y vuelve a intentar.',
  'resource-exhausted': 'Fueron muchos intentos seguidos. Espera unos minutos y vuelve a intentar.',
  unauthenticated: 'Tu sesión se cerró. Vuelve a entrar e intenta de nuevo.',
  'storage/unauthenticated': 'Tu sesión se cerró. Vuelve a entrar e intenta de nuevo.',
};

export interface ErrorClasificado {
  tipo: 'revisa' | 'conexion' | 'permiso' | 'sistema';
  titulo: string;
  mensaje: string;
}

export function clasificarError(error: unknown, enLinea = true): ErrorClasificado {
  const e = error as { message?: string; code?: string; esErrorDeDato?: boolean } | null;
  const msg = String(e?.message || (typeof error === 'string' ? error : '') || '').trim();
  const code = String(e?.code || '');
  if (e?.esErrorDeDato || (msg && PATRONES_DE_DATO.some((p) => p.test(msg)))) {
    return { tipo: 'revisa', titulo: 'Revisa este dato', mensaje: msg };
  }
  const codigo = code.replace(/^functions\//, '').toLowerCase();
  if (MENSAJES_DE_DATO[codigo]) {
    return { tipo: 'revisa', titulo: 'Revisa esto', mensaje: MENSAJES_DE_DATO[codigo] };
  }
  // Sin texto propio (o solo el código) no hay nada que corregir: se trata como falla.
  if (code.startsWith('functions/') && CODIGOS_DE_DATO.includes(codigo) && msg.includes(' ')) {
    return { tipo: 'revisa', titulo: 'Revisa este dato', mensaje: msg };
  }
  if (!enLinea || PATRONES_CONEXION.some((p) => p.test(msg) || p.test(code))) {
    return {
      tipo: 'conexion',
      titulo: 'Sin conexión',
      mensaje: 'No hay internet o está muy lento. Revisa la conexión e intenta de nuevo.',
    };
  }
  if (PATRONES_PERMISO.some((p) => p.test(msg) || p.test(code))) {
    return {
      tipo: 'permiso',
      titulo: 'Sin permiso',
      mensaje: 'Tu usuario no tiene permiso para esto. Pídele acceso a la dueña de la clínica.',
    };
  }
  return {
    tipo: 'sistema',
    titulo: 'Falla del sistema',
    mensaje:
      'No fue un error tuyo: el sistema no pudo terminar. Intenta de nuevo; si sigue igual, avisa a administración.',
  };
}
