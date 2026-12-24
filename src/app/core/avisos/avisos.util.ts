/**
 * Spec 139 — cada mensaje dice QUÉ pasó: ya quedó, dato que corregir, aviso, sin conexión o falla del
 * sistema. Antes casi todo salía como «Error» rojo y la doctora no sabía si fue ella o el sistema.
 */
export type TipoAviso = 'listo' | 'aviso' | 'revisa' | 'conexion' | 'sistema';

/** Error causado por un dato (stock insuficiente, código repetido…): el mensaje se muestra tal cual. */
export class ErrorDeDato extends Error {
  readonly esErrorDeDato = true;
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorDeDato';
  }
}

/** Mensajes que el sistema ya lanza y que son de dato, no de falla. */
const PATRONES_DE_DATO = [
  /stock insuficiente/i,
  /ya existe un producto/i,
  /el costo debe ser menor/i,
  /la cantidad debe/i,
  /cantidad (inválida|invalida)/i,
  /motivo/i,
  /no hay suficiente/i,
  /selecciona/i,
  /completa/i,
  /solo un supervisor/i,
];

const PATRONES_CONEXION = [/network/i, /offline/i, /unavailable/i, /failed to fetch/i, /timeout/i, /sin conexi/i];
const PATRONES_PERMISO = [/permission[_ ]denied/i, /permiso/i, /unauthorized/i, /unauthenticated/i];

export interface ErrorClasificado {
  tipo: 'revisa' | 'conexion' | 'sistema';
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
  if (!enLinea || PATRONES_CONEXION.some((p) => p.test(msg) || p.test(code))) {
    return {
      tipo: 'conexion',
      titulo: 'Sin conexión',
      mensaje: 'No se pudo guardar porque no hay internet. Revisa la conexión e intenta de nuevo.',
    };
  }
  if (PATRONES_PERMISO.some((p) => p.test(msg) || p.test(code))) {
    return {
      tipo: 'sistema',
      titulo: 'Sin permiso',
      mensaje: 'Tu usuario no tiene permiso para esto. Pídele acceso a la dueña de la clínica.',
    };
  }
  return {
    tipo: 'sistema',
    titulo: 'Falla del sistema',
    mensaje: 'No fue un error tuyo: el sistema no pudo terminar. Ya quedó anotado para revisarlo. Intenta de nuevo.',
  };
}
