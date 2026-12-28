/**
 * Ventana única para hablarle al usuario (specs 084 y 149).
 *
 * TODO mensaje pasa por aquí: siempre es un modal al centro (nunca un aviso suelto ni un alert del
 * navegador) y siempre dice de qué tipo es, con su color, su icono y su letrero:
 * - listo: ya quedó.
 * - info: algo para saber.
 * - alerta: falta un dato o hay algo que revisar. NO es una falla.
 * - pregunta: hay que confirmar o escribir algo.
 * - error: de verdad falló el sistema. Usarlo solo desde `mostrarFalla` (core/ui/mensajes).
 */
import Swal, { SweetAlertIcon, SweetAlertOptions, SweetAlertResult } from 'sweetalert2';

/** Confirm primario = `--katzen-verde`; cancel = slate. */
export const KATZEN_SWAL_CONFIRM = '#0A969B';
export const KATZEN_SWAL_CANCEL = '#64748b';
/** Destructivo «Borrar» / advertencias — override explícito en el fire. */
export const KATZEN_SWAL_DANGER = '#b91c1c';

export type TipoMensaje = 'listo' | 'info' | 'alerta' | 'pregunta' | 'error';

export const LETRERO_MENSAJE: Record<TipoMensaje, string> = {
  listo: 'Listo',
  info: 'Información',
  alerta: 'Alerta',
  pregunta: 'Confirma',
  error: 'Falla del sistema',
};

/** Un mensaje de «listo» se cierra solo, pero da tiempo de leerlo. */
const LISTO_MINIMO_MS = 1800;
const LISTO_CON_TEXTO_LARGO_MS = 4500;

export function tipoDeMensaje(o: SweetAlertOptions): TipoMensaje {
  if (o.icon === 'error') return 'error';
  if (o.icon === 'success') return 'listo';
  if (o.icon === 'info' && !o.input) return 'info';
  if (o.icon === 'question' || o.input || o.showCancelButton) return 'pregunta';
  return o.icon === 'warning' ? 'alerta' : 'info';
}

/** Deja las opciones con la forma común: modal, tipo visible, botones en español y sin prisa por cerrarse. */
export function prepararMensaje(
  opciones: SweetAlertOptions,
  letrero?: string,
  tipoFijo?: TipoMensaje
): SweetAlertOptions {
  const o = { ...opciones } as SweetAlertOptions & Record<string, unknown>;
  const tipo = tipoFijo ?? tipoDeMensaje(o);
  delete o['toast'];
  delete o['position'];
  delete o['timerProgressBar'];

  if (tipo === 'listo' && o.timer) {
    const largo = `${o.text ?? ''}`.length > 60;
    o.timer = Math.max(Number(o.timer), largo ? LISTO_CON_TEXTO_LARGO_MS : LISTO_MINIMO_MS);
  } else if (o.timer) {
    // Lo que hay que leer no se quita solo.
    delete o.timer;
    o.showConfirmButton = true;
  }

  const abrir = o.willOpen;
  return {
    confirmButtonText: 'Entendido',
    cancelButtonText: 'Cancelar',
    confirmButtonColor: KATZEN_SWAL_CONFIRM,
    ...o,
    cancelButtonColor: KATZEN_SWAL_CANCEL,
    customClass: {
      ...(typeof o.customClass === 'object' ? o.customClass : {}),
      popup: `kz-msg kz-msg--${tipo}`,
    },
    willOpen: (popup: HTMLElement) => {
      ponerLetrero(popup, letrero || LETRERO_MENSAJE[tipo]);
      abrir?.(popup);
    },
  } as SweetAlertOptions;
}

function ponerLetrero(popup: HTMLElement, texto: string): void {
  const titulo = popup.querySelector('.swal2-title');
  if (!titulo) return;
  const p = document.createElement('p');
  p.className = 'kz-msg__tipo';
  p.id = 'kz-msg-tipo';
  p.textContent = texto;
  titulo.before(p);
  popup.setAttribute('aria-labelledby', 'kz-msg-tipo swal2-title');
}

/** Para poner en `html` algo que escribió una persona. */
export function escaparHtml(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Mensaje abierto que alguien tiene que leer: el siguiente espera a que lo cierren. */
let pendiente: { clave: string; promesa: Promise<SweetAlertResult> } | null = null;

/** Solo para pruebas: olvida el mensaje que una prueba dejó abierto. */
export function reiniciarMensajes(): void {
  pendiente = null;
}

function mostrar(opciones: SweetAlertOptions, letrero?: string, tipoFijo?: TipoMensaje): Promise<SweetAlertResult> {
  const o = prepararMensaje(opciones, letrero, tipoFijo);
  const tipo = tipoFijo ?? tipoDeMensaje(o);
  if (tipo === 'listo' && o.timer && !pendiente) return Swal.fire(o);

  // Si el internet se cae fallan varias cargas a la vez: el mismo mensaje se muestra una sola vez.
  const clave = [o.icon, o.title, o.text, o.html].join('|');
  if (pendiente?.clave === clave && tipo !== 'pregunta') return pendiente.promesa;

  const promesa = pendiente ? pendiente.promesa.then(() => Swal.fire(o)) : Swal.fire(o);
  const actual = { clave, promesa };
  pendiente = actual;
  const soltar = () => {
    if (pendiente === actual) pendiente = null;
  };
  promesa.then(soltar, soltar);
  return promesa;
}

export const KatzenSwal = {
  /** Igual que `Swal.fire`, por opciones o por (título, texto, icono). El texto suelto nunca se lee como HTML. */
  fire<T = any>(
    tituloUOpciones: string | SweetAlertOptions,
    texto?: string,
    icono?: SweetAlertIcon
  ): Promise<SweetAlertResult<T>> {
    const o =
      typeof tituloUOpciones === 'string'
        ? ({ title: tituloUOpciones, text: texto, icon: icono } as SweetAlertOptions)
        : tituloUOpciones;
    return mostrar(o) as Promise<SweetAlertResult<T>>;
  },
  /** Con un letrero propio (por ejemplo «Sin conexión») en lugar del que toca por tipo. */
  fireConLetrero(letrero: string, opciones: SweetAlertOptions, tipo?: TipoMensaje): Promise<SweetAlertResult> {
    return mostrar(opciones, letrero, tipo);
  },
  DismissReason: Swal.DismissReason,
};

export default KatzenSwal;
