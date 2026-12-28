/**
 * Spec 146 — Inventario del día a día para veterinarias (lista y «Llegó mercancía»).
 * Lógica pura: sin Firebase ni costos.
 */
import { Producto } from '../../shared/inventario.models';
import { formatLocalDate } from '../../core/utils/periodo-filtro.util';
import { productoDescuentaInventarioPos } from '../../core/utils/producto-search.util';
import { permiteDecimales, contenidoPorPresentacion, textoExistencia } from '../inventario-unidades.util';
import {
  FiltroCatalogo,
  caducaPronto,
  coincideCatalogo,
  diasParaCaducar,
  esPorPedir,
  faltaPrecio,
} from '../inventario-catalogo-filtro.util';

export { caducaPronto, diasParaCaducar, faltaPrecio };

export type VistaAlmacen = 'todo' | 'pedir' | 'caduca' | 'precio';

/** Categorías que siempre caducan: se pide la fecha al recibir (en las demás, solo si ya tenían fecha). */
const CATEGORIAS_CON_CADUCIDAD: ReadonlySet<string> = new Set(['medicamento', 'medicamentos', 'vacuna', 'vacunas']);

/** Cosas que se cuentan en el anaquel: ni servicios guardados como producto ni paquetes. */
export function esMercancia(p: Producto): boolean {
  return p?.activo !== false && !p.esKit && productoDescuentaInventarioPos(p);
}

export function pideCaducidad(p: Pick<Producto, 'categoria' | 'fecha_caducidad'>): boolean {
  return !!p.fecha_caducidad || CATEGORIAS_CON_CADUCIDAD.has(String(p.categoria || '').toLowerCase());
}

export function filtrarAlmacen(
  productos: Producto[],
  vista: VistaAlmacen,
  filtro: Pick<FiltroCatalogo, 'texto' | 'categoria'>,
  hoy: Date = new Date()
): Producto[] {
  const lista = productos.filter((p) => {
    if (vista === 'pedir' && !esPorPedir(p)) return false;
    if (vista === 'caduca' && !caducaPronto(p, hoy)) return false;
    if (vista === 'precio' && !faltaPrecio(p)) return false;
    return coincideCatalogo(p, { ...filtro, porPedir: false });
  });
  if (vista === 'pedir') return lista.sort((a, b) => (Number(a.stock_actual) || 0) - (Number(b.stock_actual) || 0));
  if (vista === 'caduca') return lista.sort((a, b) => (diasParaCaducar(a, hoy) ?? 0) - (diasParaCaducar(b, hoy) ?? 0));
  return lista;
}

export interface EtiquetaExistencia {
  texto: string;
  tono: 'bien' | 'pedir' | 'cero';
}

/** «12» si se cuenta por piezas; «500 ml · 5 frascos» si lleva medida o presentación. */
function cuantoHay(p: Producto): string {
  const hay = Number(p.stock_actual) || 0;
  return permiteDecimales(p.unidad_medida) || contenidoPorPresentacion(p) > 1 ? textoExistencia(hay, p) : String(hay);
}

export function etiquetaExistencia(p: Producto): EtiquetaExistencia {
  const hay = Number(p.stock_actual) || 0;
  if (hay <= 0) return { texto: 'Se acabó', tono: 'cero' };
  if (esPorPedir(p)) return { texto: `${hay === 1 ? 'Queda' : 'Quedan'} ${cuantoHay(p)}, pedir`, tono: 'pedir' };
  return { texto: `Hay ${cuantoHay(p)}`, tono: 'bien' };
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** '2027-02-28' → 'feb 2027'. */
export function caducidadCorta(iso: string | null | undefined): string {
  const [a, m] = String(iso || '').split('-');
  const mes = MESES[Number(m) - 1];
  return a && mes ? `${mes} ${a}` : '';
}

/** '2027-02-28' → '02/2027', para volver a escribirla. */
export function caducidadParaCampo(iso: string | null | undefined): string {
  const [a, m] = String(iso || '').split('-');
  return a && m ? `${m}/${a}` : '';
}

/**
 * Lo que trae el empaque: «11/27», «11/2027», «11-2027» o «1127».
 * Devuelve el último día de ese mes, o `null` si no se entiende.
 */
export function leerCaducidad(texto: string): string | null {
  const m = /^\s*(\d{1,2})\s*[/\-. ]?\s*(\d{4}|\d{2})\s*$/.exec(String(texto || ''));
  if (!m) return null;
  const mes = Number(m[1]);
  const anio = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  if (mes < 1 || mes > 12 || anio < 2000 || anio > 2099) return null;
  return formatLocalDate(new Date(anio, mes, 0));
}

/**
 * El producto guarda una sola fecha: la que caduca primero de lo que hay en el anaquel.
 * Si ya no quedaba nada, manda la de lo que acaba de llegar.
 */
export function caducidadAlRecibir(
  actual: string | null | undefined,
  habia: number,
  nueva: string | null | undefined
): string | null {
  if (!nueva) return actual || null;
  if (!actual || !(habia > 0)) return nueva;
  return nueva < actual ? nueva : actual;
}

export function textoListaPorPedir(productos: Producto[]): string {
  const filas = productos.map((p) => {
    const hay = Math.max(0, Number(p.stock_actual) || 0);
    return `• ${p.nombre}${p.presentacion ? ` (${p.presentacion})` : ''}: ${hay ? `quedan ${cuantoHay(p)}` : 'se acabó'}`;
  });
  return `Por pedir, KatzenVet\n${filas.join('\n')}`;
}
