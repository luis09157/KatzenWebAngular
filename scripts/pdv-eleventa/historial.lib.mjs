/**
 * Historial de Eleventa → web: ventas, salidas de dinero y movimientos de inventario.
 * Solo agrega registros con llave fija (`eleventa-…`): repetirlo no duplica. No toca existencias.
 */
export const CAJA = 'Katzen/Caja/Movimientos';
export const INVENTARIO = 'Katzen/Inventario/Movimientos';

const num = (v) => Number(v) || 0;
const pesos = (v) => Math.round(num(v) * 100) / 100;
const codigoNorm = (c) =>
  String(c ?? '')
    .trim()
    .toUpperCase();
/** Eleventa guarda hora local de Monterrey (UTC-6, sin horario de verano). */
const iso = (local) => new Date(`${local.trim().replace(' ', 'T').slice(0, 19)}-06:00`).toISOString();
const dia = (local) => local.trim().slice(0, 10);

export function leerHistorial(buffer) {
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    texto = new TextDecoder('windows-1252').decode(buffer);
  }
  const h = { ultimaVenta: '', tickets: [], lineas: [], dinero: [], inventario: [] };
  for (const renglon of texto.split(/\r?\n/)) {
    const [t, ...c] = renglon.trimEnd().split('|');
    if (t === 'U') h.ultimaVenta = c[0];
    else if (t === 'T')
      h.tickets.push({
        id: c[0],
        folio: c[1],
        fecha: c[2],
        total: pesos(c[3]),
        ganancia: pesos(c[4]),
        forma: c[5].trim(),
        devuelto: pesos(c[6]),
      });
    else if (t === 'L')
      h.lineas.push({
        ticket: c[0],
        codigo: c[1].trim(),
        nombre: c[2].trim(),
        cantidad: num(c[3]),
        precio: pesos(c[4]),
        departamento: (c[5] || '').trim(),
      });
    else if (t === 'M')
      h.dinero.push({ id: c[0], tipo: c[1].trim(), monto: pesos(c[2]), fecha: c[3], comentario: (c[4] || '').trim() });
    else if (t === 'H')
      h.inventario.push({
        id: c[0],
        tipo: c[1].trim(),
        habia: num(c[2]),
        cantidad: num(c[3]),
        fecha: c[4],
        codigo: (c[5] || '').trim(),
      });
  }
  if (!h.tickets.length) throw new Error('La extracción no trae ventas.');
  return h;
}

const CATEGORIA = {
  consultorio: 'consulta',
  grooming: 'banio',
  farmacia: 'venta_producto',
  alimento: 'venta_producto',
  petshop: 'venta_producto',
  ropa: 'venta_producto',
};
const METODO = { e: 'efectivo', t: 'tarjeta' };
const MOVIMIENTO = {
  s: { tipo: 'salida', signo: -1, motivo: 'Venta en Eleventa' },
  e: { tipo: 'entrada', signo: 1, motivo: 'Entrada en Eleventa' },
  d: { tipo: 'entrada', signo: 1, motivo: 'Devolución en Eleventa' },
};

const SUELDO = /\b(sueldos?|suledos?)\b|n[oó]mina/i;

/** Categoría de una salida de efectivo según su comentario. «Suledos» así está escrito en Eleventa. */
export function categoriaSalida(comentario, personal = []) {
  if (/^devoluci/i.test(comentario)) return 'otro';
  if (SUELDO.test(comentario)) return 'sueldos';
  // Nombres del personal (archivo local, no va al repositorio): lo que los nombra es sueldo.
  const palabras = comentario.toLowerCase().split(/[^\p{L}]+/u);
  if (personal.some((n) => palabras.includes(n.toLowerCase()))) return 'sueldos';
  return /renta/i.test(comentario) ? 'operativo' : 'proveedores';
}

/**
 * Compara por mes lo que dicen las copias de Eleventa contra lo que hay en la web. No escribe.
 * @param {Record<string, object>} esperados registros de caja de `armarHistorial` (ruta → registro)
 * @param {Record<string, object>} web Katzen/Caja/Movimientos
 */
export function cuadrePorMes(esperados, web) {
  const meses = new Map();
  const total = () => ({ ventas: 0, montoVentas: 0, salidas: 0, montoSalidas: 0 });
  const sumar = (lado, m) => {
    const mes = m.fecha.slice(0, 7);
    if (!meses.has(mes)) meses.set(mes, { eleventa: total(), web: total() });
    const t = meses.get(mes)[lado];
    const [n, monto] = m.tipo === 'ingreso' ? ['ventas', 'montoVentas'] : ['salidas', 'montoSalidas'];
    t[n]++;
    t[monto] = pesos(t[monto] + num(m.monto));
  };
  Object.values(esperados).forEach((m) => sumar('eleventa', m));
  Object.values(web || {})
    .filter((m) => m?.origenPdv === 'eleventa' && m.activo !== false)
    .forEach((m) => sumar('web', m));
  return [...meses]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mes, t]) => ({ mes, ...t, cuadra: Object.keys(t.web).every((k) => t.web[k] === t.eleventa[k]) }));
}

/**
 * @param {ReturnType<typeof leerHistorial>} h
 * @param {Record<string, object>} productos Katzen/Inventario/Productos
 * @param {{hasta: string}} opciones último día (YYYY-MM-DD) que se carga, incluido
 */
export function armarHistorial(h, productos, { hasta, prefijo = '', personal = [] }) {
  const registros = {};
  const r = {
    registros,
    ventas: 0,
    totalVentas: 0,
    salidasDinero: 0,
    totalSalidas: 0,
    movimientos: { salida: 0, entrada: 0 },
    sinProducto: new Set(),
    omitidos: [],
  };

  const porTicket = new Map();
  for (const l of h.lineas) porTicket.set(l.ticket, [...(porTicket.get(l.ticket) || []), l]);

  for (const t of h.tickets) {
    if (dia(t.fecha) > hasta) continue;
    const metodoPago = METODO[t.forma];
    if (!metodoPago || t.total <= 0) {
      r.omitidos.push(`Ticket ${t.folio}: ${metodoPago ? 'total en cero' : `forma de pago "${t.forma}"`}`);
      continue;
    }
    const lineas = porTicket.get(t.id) || [];
    const mayor = [...lineas].sort((a, b) => b.precio * b.cantidad - a.precio * a.cantidad)[0];
    const resumen = lineas.map((l) => (l.cantidad === 1 ? l.nombre : `${l.cantidad} × ${l.nombre}`)).join(', ');
    registros[`${CAJA}/eleventa-${prefijo}t${t.id}`] = {
      tipo: 'ingreso',
      monto: t.total,
      metodoPago,
      ivaDeclarado: false,
      concepto: `Eleventa folio ${t.folio}: ${resumen}`.slice(0, 300),
      fecha: dia(t.fecha),
      categoria: CATEGORIA[mayor?.departamento.toLowerCase()] || 'otro',
      costoAsociado: pesos(t.total - t.ganancia),
      margenEstimado: t.ganancia,
      activo: true,
      createdAt: iso(t.fecha),
      origenPdv: 'eleventa',
      lineas: lineas.map(({ codigo, nombre, cantidad, precio }) => ({ codigo, nombre, cantidad, precio })),
    };
    r.ventas++;
    r.totalVentas = pesos(r.totalVentas + t.total);
  }

  for (const m of h.dinero) {
    if (dia(m.fecha) > hasta) continue;
    if (m.tipo !== 's' || m.monto <= 0) {
      r.omitidos.push(`Movimiento de dinero ${m.id} de tipo "${m.tipo}"`);
      continue;
    }
    registros[`${CAJA}/eleventa-${prefijo}m${m.id}`] = {
      tipo: 'egreso',
      monto: m.monto,
      metodoPago: 'efectivo',
      ivaDeclarado: false,
      concepto: `Eleventa: ${m.comentario || 'salida de efectivo'}`,
      fecha: dia(m.fecha),
      categoria: categoriaSalida(m.comentario, personal),
      activo: true,
      createdAt: iso(m.fecha),
      origenPdv: 'eleventa',
    };
    r.salidasDinero++;
    r.totalSalidas = pesos(r.totalSalidas + m.monto);
  }

  const idPorCodigo = new Map();
  for (const [id, p] of Object.entries(productos || {})) {
    const c = codigoNorm(p?.pdvCodigo || p?.codigo_barras);
    // Si hay dos con el mismo código, gana el que sigue activo.
    if (c && (!idPorCodigo.has(c) || p.activo !== false)) idPorCodigo.set(c, id);
  }
  for (const m of h.inventario) {
    const que = MOVIMIENTO[m.tipo];
    // Los ajustes de conteo ('a') no se traen.
    if (!que || dia(m.fecha) > hasta || m.cantidad === 0) continue;
    const productoId = idPorCodigo.get(codigoNorm(m.codigo));
    if (!productoId) {
      r.sinProducto.add(m.codigo);
      continue;
    }
    const cantidad = Math.abs(m.cantidad);
    registros[`${INVENTARIO}/eleventa-${prefijo}h${m.id}`] = {
      tipo: que.tipo,
      producto_id: productoId,
      cantidad,
      cantidad_anterior: m.habia,
      cantidad_nueva: m.habia + que.signo * cantidad,
      motivo: que.motivo,
      costo_unitario: 0,
      costo_total: 0,
      usuario_responsable_id: 'eleventa',
      observaciones: 'Historial de Eleventa',
      created_at: iso(m.fecha),
      origenPdv: 'eleventa',
    };
    r.movimientos[que.tipo]++;
  }
  return r;
}
