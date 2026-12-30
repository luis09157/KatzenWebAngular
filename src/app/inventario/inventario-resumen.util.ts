/**
 * Spec 151 — números del inicio, de «Por atender» y de los informes de Inventario.
 * Una sola regla por número, para que diga lo mismo en todas las pantallas. Sin Firebase.
 */
import { Movimiento, OrdenCompra, Producto } from '../shared/inventario.models';
import { caducaPronto, diasParaCaducar, esPorPedir, faltaPrecio } from './inventario-catalogo-filtro.util';
import { etiquetaCategoriaProducto } from './productos/producto-identificacion.util';

export type VistaPorAtender = 'pedir' | 'caduca' | 'precio';

const num = (v: unknown): number => Number(v) || 0;
const existencia = (p: Producto): number => Math.max(0, num(p.stock_actual));

/** Lo que hay que atender, primero lo más urgente. */
export function productosPorAtender(productos: Producto[], vista: VistaPorAtender, hoy: Date = new Date()): Producto[] {
  const activos = productos.filter((p) => p.activo !== false);
  if (vista === 'precio') return activos.filter(faltaPrecio);
  if (vista === 'caduca') {
    return activos
      .filter((p) => caducaPronto(p, hoy))
      .sort((a, b) => (diasParaCaducar(a, hoy) ?? 0) - (diasParaCaducar(b, hoy) ?? 0));
  }
  return activos
    .filter(esPorPedir)
    .sort(
      (a, b) =>
        Number(existencia(a) > 0) - Number(existencia(b) > 0) ||
        existencia(a) / num(a.stock_minimo) - existencia(b) / num(b.stock_minimo)
    );
}

/** Productos por pedir o por caducar (cada uno cuenta una vez): el número de la campanita. */
export function contarPorAtender(productos: Producto[], hoy: Date = new Date()): number {
  return productos.filter((p) => p.activo !== false && (esPorPedir(p) || caducaPronto(p, hoy))).length;
}

export function yaCaduco(p: Producto, hoy: Date = new Date()): boolean {
  const dias = diasParaCaducar(p, hoy);
  return dias !== null && dias < 0;
}

export function textoCaducidad(p: Producto, hoy: Date = new Date()): string {
  const dias = diasParaCaducar(p, hoy);
  if (dias === null) return '';
  if (dias < 0) return dias === -1 ? 'Caducó ayer' : `Caducó hace ${-dias} días`;
  if (dias === 0) return 'Caduca hoy';
  return dias === 1 ? 'Caduca mañana' : `Caduca en ${dias} días`;
}

export function pedidosEnCamino(ordenes: OrdenCompra[]): OrdenCompra[] {
  return ordenes.filter((o) => o.estado === 'enviada' || o.estado === 'parcial');
}

export interface DineroCategoria {
  valor: string;
  etiqueta: string;
  productos: number;
  costo: number;
  venta: number;
}

export interface DineroInventario {
  costo: number;
  venta: number;
  /** Con existencias pero sin costo: por eso el total puede salir de menos. */
  sinCosto: number;
  categorias: DineroCategoria[];
}

/** Lo que hay × precio, por categoría. Solo cuenta lo que tiene existencias. */
export function dineroEnInventario(productos: Producto[]): DineroInventario {
  const porCategoria = new Map<string, DineroCategoria>();
  let sinCosto = 0;
  for (const p of productos) {
    if (p.activo === false || !existencia(p)) continue;
    if (!num(p.precio_compra)) sinCosto++;
    const valor = String(p.categoria || '').trim();
    const c = porCategoria.get(valor) || {
      valor,
      etiqueta: valor ? etiquetaCategoriaProducto(valor) : 'Sin categoría',
      productos: 0,
      costo: 0,
      venta: 0,
    };
    c.productos++;
    c.costo += existencia(p) * num(p.precio_compra);
    c.venta += existencia(p) * num(p.precio_venta);
    porCategoria.set(valor, c);
  }
  const categorias = [...porCategoria.values()].sort((a, b) => b.costo - a.costo || b.venta - a.venta);
  const suma = (campo: 'costo' | 'venta') => categorias.reduce((s, c) => s + c[campo], 0);
  return { costo: suma('costo'), venta: suma('venta'), sinCosto, categorias };
}

/** Movimientos de los últimos `dias`, contando hoy. */
export function movimientosDesde(movimientos: Movimiento[], dias: number, hoy: Date = new Date()): Movimiento[] {
  const desde = inicioPeriodo(dias, hoy).getTime();
  return movimientos.filter((m) => new Date(m.created_at).getTime() >= desde);
}

export function inicioPeriodo(dias: number, hoy: Date = new Date()): Date {
  return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias + 1);
}

export type EleccionPeriodo = number | 'todo' | 'rango';

export interface PeriodoInforme {
  desde: Date;
  hasta: Date;
  /** Días que abarca, contando las dos puntas. */
  dias: number;
}

/**
 * Fechas de un informe: los últimos N días, todo lo que hay o de una fecha a otra (en cualquier orden).
 * Con «rango» a medias se usan los últimos 30 días.
 */
export function periodoInforme(
  eleccion: EleccionPeriodo,
  movimientos: Movimiento[],
  rango: { desde: Date | null; hasta: Date | null } = { desde: null, hasta: null },
  hoy: Date = new Date()
): PeriodoInforme {
  const dia = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  let desde = inicioPeriodo(typeof eleccion === 'number' ? eleccion : 30, hoy);
  let hasta = dia(hoy);
  if (eleccion === 'todo') {
    const primero = movimientos.reduce(
      (min, m) => Math.min(min, new Date(m.created_at).getTime() || min),
      hasta.getTime()
    );
    desde = dia(new Date(primero));
  } else if (eleccion === 'rango' && rango.desde && rango.hasta) {
    [desde, hasta] = [dia(rango.desde), dia(rango.hasta)].sort((a, b) => a.getTime() - b.getTime());
  }
  return { desde, hasta, dias: Math.round((hasta.getTime() - desde.getTime()) / 86400000) + 1 };
}

/** Movimientos entre dos días, incluidos completos. */
export function movimientosEntre(movimientos: Movimiento[], desde: Date, hasta: Date): Movimiento[] {
  const ini = desde.getTime();
  const fin = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() + 1).getTime();
  return movimientos.filter((m) => {
    const t = new Date(m.created_at).getTime();
    return t >= ini && t < fin;
  });
}

export interface ProductoUsado {
  producto: Producto;
  cantidad: number;
  /** Para cuántos días alcanza lo que hay si se sigue usando igual. */
  alcanza: number;
}

/** Lo que más sale. `movimientos` ya viene recortado al periodo de `dias`. */
export function masUsados(productos: Producto[], movimientos: Movimiento[], dias: number): ProductoUsado[] {
  const salio = new Map<string, number>();
  for (const m of movimientos) {
    if (m.tipo === 'salida') salio.set(m.producto_id, (salio.get(m.producto_id) || 0) + num(m.cantidad));
  }
  return productos
    .filter((p) => p.activo !== false && num(salio.get(p.id || '')) > 0)
    .map((producto) => {
      const cantidad = num(salio.get(producto.id || ''));
      return { producto, cantidad, alcanza: Math.floor(existencia(producto) / (cantidad / dias)) };
    })
    .sort((a, b) => b.cantidad - a.cantidad);
}

/** Tiene existencias y no salió nada en el periodo; los recién dados de alta no cuentan. */
export function sinMoverse(productos: Producto[], movimientos: Movimiento[], desde: Date): Producto[] {
  const salieron = new Set(movimientos.filter((m) => m.tipo === 'salida').map((m) => m.producto_id));
  const dinero = (p: Producto): number => existencia(p) * num(p.precio_compra);
  return productos
    .filter((p) => p.activo !== false && existencia(p) > 0 && !salieron.has(p.id || ''))
    .filter((p) => !(new Date(p.created_at).getTime() >= desde.getTime()))
    .sort((a, b) => dinero(b) - dinero(a));
}
