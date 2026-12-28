/**
 * Spec 136 — Contar inventario con lector de código (o buscando por nombre).
 * La persona escanea, escribe cuántos hay y sigue; al final se aplican todos los ajustes juntos
 * (con `InventarioService.importarFilas`, que deja cada cambio como «ajuste» en Movimientos).
 * Funciones puras: no tocan Firebase.
 */
import { ErrorDeDato } from '../../core/avisos/avisos.util';
import { Producto } from '../../shared/inventario.models';
import { normalizarTextoBusqueda } from '../../core/utils/text-search.util';
import { FilaPlan, normalizarCodigo } from '../importar/importar-inventario.util';

export interface RenglonConteo {
  productoId: string;
  nombre: string;
  codigo: string;
  unidad: string;
  /** Existencia del sistema cuando se contó (para ver la diferencia). */
  enSistema: number;
  contado: number;
  /** Veces que se escaneó/sumó (informativo). */
  lecturas: number;
  actualizado: string;
}

export interface Conteo {
  version: 1;
  iniciado: string;
  renglones: RenglonConteo[];
}

export const CLAVE_BORRADOR_CONTEO = 'katzen.inventario.conteo.v1';

export function conteoNuevo(ahora = new Date()): Conteo {
  return { version: 1, iniciado: ahora.toISOString(), renglones: [] };
}

/** Busca por código de barras / código de Eleventa exacto (sin espacios ni mayúsculas). */
export function buscarPorCodigo(productos: Producto[], texto: string): Producto | null {
  const k = normalizarCodigo(texto);
  if (!k) return null;
  return (
    productos.find(
      (p) => p.activo !== false && (normalizarCodigo(p.codigo_barras) === k || normalizarCodigo(p.pdvCodigo) === k)
    ) ?? null
  );
}

/** Sugerencias por nombre, código o marca (todas las palabras, sin acentos), máximo `max`. */
export function sugerencias(productos: Producto[], texto: string, max = 8): Producto[] {
  const palabras = normalizarTextoBusqueda(texto).split(' ').filter(Boolean);
  if (!palabras.length) return [];
  const out: Producto[] = [];
  for (const p of productos) {
    if (p.activo === false) continue;
    const h = normalizarTextoBusqueda(`${p.nombre} ${p.codigo_barras} ${p.pdvCodigo ?? ''} ${p.marca ?? ''}`);
    if (palabras.every((w) => h.includes(w))) out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Agrega lo contado de un producto. `modo` «sumar»: otro anaquel del mismo producto (se suma);
 * «reemplazar»: corrige lo que se había contado.
 */
export function registrar(
  conteo: Conteo,
  producto: Producto,
  cantidad: number,
  modo: 'sumar' | 'reemplazar' = 'sumar',
  ahora = new Date()
): Conteo {
  if (!producto.id) throw new Error('El producto no tiene id.');
  if (!Number.isFinite(cantidad) || cantidad < 0) throw new ErrorDeDato('Escribe una cantidad de 0 o más.');
  if (cantidad > 1_000_000) throw new ErrorDeDato('La cantidad es demasiado grande; revisa el número.');
  const cant = Math.round(cantidad * 1000) / 1000;
  const previo = conteo.renglones.find((r) => r.productoId === producto.id);
  const actualizado = ahora.toISOString();
  if (previo) {
    const contado = modo === 'sumar' ? Math.round((previo.contado + cant) * 1000) / 1000 : cant;
    const renglon = { ...previo, contado, lecturas: previo.lecturas + 1, actualizado };
    // El último contado va hasta arriba.
    return { ...conteo, renglones: [renglon, ...conteo.renglones.filter((r) => r.productoId !== producto.id)] };
  }
  const nuevo: RenglonConteo = {
    productoId: producto.id,
    nombre: producto.nombre || 'Producto',
    codigo: producto.codigo_barras || producto.pdvCodigo || '',
    unidad: producto.unidad_medida || '',
    enSistema: Number(producto.stock_actual) || 0,
    contado: cant,
    lecturas: 1,
    actualizado,
  };
  return { ...conteo, renglones: [nuevo, ...conteo.renglones] };
}

export function quitar(conteo: Conteo, productoId: string): Conteo {
  return { ...conteo, renglones: conteo.renglones.filter((r) => r.productoId !== productoId) };
}

export function diferencia(r: RenglonConteo): number {
  return Math.round((r.contado - r.enSistema) * 1000) / 1000;
}

export interface ResumenConteo {
  contados: number;
  conDiferencia: number;
  faltan: number;
  sobran: number;
  sinContar: number;
}

/** Cuántos productos activos faltan por contar se calcula contra el catálogo. */
export function resumen(conteo: Conteo, productos: Producto[]): ResumenConteo {
  const ids = new Set(conteo.renglones.map((r) => r.productoId));
  let faltan = 0;
  let sobran = 0;
  for (const r of conteo.renglones) {
    const d = diferencia(r);
    if (d < 0) faltan++;
    if (d > 0) sobran++;
  }
  const activos = productos.filter((p) => p.activo !== false && !p.soloDemo && p.id);
  return {
    contados: conteo.renglones.length,
    conDiferencia: faltan + sobran,
    faltan,
    sobran,
    sinContar: activos.filter((p) => !ids.has(p.id!)).length,
  };
}

/** Productos activos que no se han contado (para revisar antes de terminar), por nombre. */
export function sinContar(conteo: Conteo, productos: Producto[]): Producto[] {
  const ids = new Set(conteo.renglones.map((r) => r.productoId));
  return productos
    .filter((p) => p.activo !== false && !p.soloDemo && p.id && !ids.has(p.id))
    .sort((a, b) => normalizarTextoBusqueda(a.nombre).localeCompare(normalizarTextoBusqueda(b.nombre)));
}

/**
 * Filas para `importarFilas`: solo los productos cuya existencia cambia respecto al sistema
 * ACTUAL (si alguien vendió mientras se contaba, se compara con lo de ese momento).
 */
export function filasParaAplicar(conteo: Conteo, productosActuales: Producto[]): FilaPlan[] {
  const porId = new Map(productosActuales.filter((p) => p.id).map((p) => [p.id!, p]));
  const filas: FilaPlan[] = [];
  conteo.renglones.forEach((r, i) => {
    const p = porId.get(r.productoId);
    if (!p) return;
    const actual = Number(p.stock_actual) || 0;
    if (actual === r.contado) return;
    filas.push({
      fila: i + 1,
      accion: 'actualizar',
      nombre: r.nombre,
      codigo: r.codigo,
      productoId: r.productoId,
      existencia: r.contado,
      existenciaAnterior: actual,
      cambios: [`Existencia ${actual} → ${r.contado}`],
      errores: [],
      avisos: [],
    });
  });
  return filas;
}

/** Renglones de productos que ya no existen en el catálogo (borrados mientras se contaba). */
export function renglonesHuerfanos(conteo: Conteo, productosActuales: Producto[]): RenglonConteo[] {
  const ids = new Set(productosActuales.map((p) => p.id));
  return conteo.renglones.filter((r) => !ids.has(r.productoId));
}

/** Lee el borrador guardado en este navegador; null si no hay o está dañado. */
export function leerBorrador(texto: string | null): Conteo | null {
  if (!texto) return null;
  try {
    const c = JSON.parse(texto) as Conteo;
    if (c?.version !== 1 || !Array.isArray(c.renglones)) return null;
    const renglones = c.renglones.filter(
      (r) =>
        r &&
        typeof r.productoId === 'string' &&
        Number.isFinite(r.contado) &&
        r.contado >= 0 &&
        Number.isFinite(r.enSistema)
    );
    return { version: 1, iniciado: String(c.iniciado || new Date().toISOString()), renglones };
  } catch {
    return null;
  }
}
