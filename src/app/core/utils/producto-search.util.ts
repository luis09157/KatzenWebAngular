import { Producto } from '../../shared/inventario.models';
import { normalizarTextoBusqueda, textoCoincide } from './text-search.util';

export const LIMITE_RESULTADOS_PRODUCTO = 40;

export function getProductoDisplayLabel(producto: Producto | null | undefined): string {
  if (!producto) return '';
  const nombre = String(producto.nombre || '').trim();
  const presentacion = String(producto.presentacion || '').trim();
  if (nombre && presentacion) return `${nombre} · ${presentacion}`;
  return nombre;
}

function textoProducto(producto: Producto): string {
  return [
    producto.nombre,
    producto.codigo_barras,
    producto.marca,
    producto.presentacion,
    producto.categoria,
    producto.subcategoria,
  ]
    .filter(Boolean)
    .join(' ');
}

function queryDesdeValor(query: unknown): string {
  if (query == null || query === '') return '';
  if (typeof query === 'string') return normalizarTextoBusqueda(query);
  if (typeof query === 'object') {
    const p = query as Producto;
    return normalizarTextoBusqueda(p.nombre || p.codigo_barras);
  }
  return '';
}

/** Productos activos con ese código exacto (QR/EAN). Más de uno = código repetido en inventario. */
export function productosConCodigo(productos: Producto[] | null | undefined, codigo: unknown): Producto[] {
  const q = normalizarTextoBusqueda(codigo);
  if (!q) return [];
  return (productos || []).filter((p) => p && p.activo !== false && normalizarTextoBusqueda(p.codigo_barras) === q);
}

/**
 * Filtra productos activos por nombre, código (QR/EAN), marca, presentación o categoría.
 * Coincidencia exacta de código primero (pegado desde escáner).
 */
export function filtrarProductos(productos: Producto[] | null | undefined, query: unknown): Producto[] {
  return buscarProductos(productos, query).slice(0, LIMITE_RESULTADOS_PRODUCTO);
}

/** Igual que `filtrarProductos` pero sin tope, para saber cuántos hay en total. */
export function buscarProductos(productos: Producto[] | null | undefined, query: unknown): Producto[] {
  const activos = (productos || []).filter((p) => p && p.activo !== false);
  const filtro = queryDesdeValor(query);
  if (!filtro) return activos;

  const exactos = productosConCodigo(activos, filtro);
  const resto = activos.filter((p) => {
    if (exactos.includes(p)) return false;
    return textoCoincide(textoProducto(p), filtro);
  });
  return [...exactos, ...resto];
}

export function productoStockBajo(producto: Producto | null | undefined): boolean {
  if (!producto) return false;
  if (!productoDescuentaInventarioPos(producto)) return false;
  const stock = Number(producto.stock_actual) || 0;
  const min = Number(producto.stock_minimo) || 0;
  return min > 0 && stock <= min;
}

/**
 * Tarifas cobradas como SKU (baños BACO, exámenes EXAM, diagnóstico) no bajan anaquel.
 * Spec 064: stock_actual=0 en baño/servicio/examen a propósito — no deben bloquear el POS.
 */
export function productoDescuentaInventarioPos(
  producto:
    | (Pick<Producto, 'categoria' | 'codigo_barras' | 'nombre' | 'soloDemo'> & {
        pdvCodigo?: string;
      })
    | null
    | undefined
): boolean {
  if (!producto) return false;
  if (producto.soloDemo) return false;
  const codigo = String(producto.pdvCodigo || producto.codigo_barras || '')
    .trim()
    .toUpperCase();
  if (/^BACO\d*/.test(codigo)) return false;
  if (/^EXAM/i.test(codigo)) return false;
  if (producto.categoria === 'diagnostico') return false;
  if (producto.categoria === 'peluqueria') {
    const nom = String(producto.nombre || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (/\bbano\b/.test(nom) || /\bcorte\b/.test(nom)) return false;
  }
  return true;
}

export function productoSinStock(producto: Producto | null | undefined): boolean {
  // Un paquete siempre tiene existencia 0: quien manda son sus componentes (`resolverVentaKit`).
  if (producto?.esKit || producto?.kitComponentes?.length) return false;
  if (!productoDescuentaInventarioPos(producto)) return false;
  return (Number(producto?.stock_actual) || 0) <= 0;
}
