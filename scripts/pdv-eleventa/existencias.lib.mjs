/**
 * Spec 064, corte — comparación de existencias Eleventa → Inventario web. Sin Firebase ni disco.
 *
 * Solo decide `stock_actual`. Nunca propone cambios de precio, nombre, categoría ni altas.
 */

export function codigoNorm(c) {
  return String(c || '')
    .trim()
    .toUpperCase();
}

function norm(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/** Mismas reglas que `destinoDe` de import-prod.mjs: estos renglones no llevan existencias. */
export function sinExistencias(fila) {
  const codigo = codigoNorm(fila.codigo);
  const d = norm(fila.descripcion);
  return (
    /^BACO\d+/.test(codigo) ||
    /^EXAM/.test(codigo) ||
    norm(fila.departamento).includes('examen') ||
    [
      'bano',
      'examen',
      'biometria',
      'coproparasit',
      'hematica',
      'domicilio',
      'honorario',
      'cirugia',
      'anticipo',
      'corte de unas',
    ].some((t) => d.includes(t))
  );
}

const UNIDADES_CON_FRACCION = ['ml', 'gr', 'kg', 'litro', 'tableta', 'dosis'];

/**
 * Spec 139: la web puede llevar un producto en ml, tabletas o dosis aunque se compre por frasco o caja.
 * Eleventa cuenta y cobra piezas, así que «5» allá no es «5» aquí.
 */
export function usaOtraUnidad(p) {
  const contenido = Number(p?.contenido_por_unidad);
  return (
    UNIDADES_CON_FRACCION.includes(String(p?.unidad_medida || '')) ||
    (!!p?.unidad_compra && p.unidad_compra !== p.unidad_medida && contenido > 0 && contenido !== 1)
  );
}

/**
 * @param {object[]} filas `productos` de pdv-extract.json (copia nueva de Eleventa)
 * @param {Record<string, object>} productosWeb Katzen/Inventario/Productos
 * @param {Record<string, object>} movimientosWeb Katzen/Inventario/Movimientos
 */
export function compararExistencias(filas, productosWeb, movimientosWeb, { incluirConMovimientos = false } = {}) {
  const r = {
    /** Se escriben. */
    cambios: [],
    iguales: 0,
    /** La web ya registró ventas o entradas desde la última carga: Eleventa no las conoce. */
    conMovimientosWeb: [],
    /** Eleventa guarda -1 cuando el artículo «no lleva inventario»: servicios y piezas sueltas. No se tocan. */
    noLlevanInventario: [],
    /** Existencia negativa (menor a -1) en Eleventa: la web queda en 0 y hay que contar el anaquel. */
    negativos: [],
    /** La web los lleva en ml, tabletas o dosis y Eleventa en piezas: se cuentan a mano. */
    otraUnidad: [],
    /** Están en Eleventa y no en la web. No se dan de alta solos. */
    nuevos: [],
    /** Vinieron de Eleventa y ya no están en la copia nueva. No se tocan. */
    yaNoEstan: [],
    /** Un código repetido: no se sabe a cuál corresponde. */
    codigosRepetidos: [],
    /** Costo o precio de Eleventa distinto al de la web. Solo informa. */
    precios: [],
    /** Productos de la web cargados desde Eleventa / encontrados en la copia nueva. */
    esperados: 0,
    encontrados: 0,
  };

  const porCodigo = new Map();
  for (const [id, p] of Object.entries(productosWeb || {})) {
    const codigo = codigoNorm(p?.pdvCodigo || p?.codigo_barras);
    if (!codigo) continue;
    porCodigo.set(codigo, [...(porCodigo.get(codigo) || []), { id, p }]);
  }

  const ultimaCarga = new Map();
  const movs = Object.values(movimientosWeb || {}).filter((m) => m?.producto_id);
  for (const m of movs) {
    if (m.origenPdv !== 'eleventa') continue;
    const t = Date.parse(m.created_at) || 0;
    if (t > (ultimaCarga.get(m.producto_id) || 0)) ultimaCarga.set(m.producto_id, t);
  }
  const conMovWeb = new Set(
    movs
      .filter(
        (m) => m.origenPdv !== 'eleventa' && (Date.parse(m.created_at) || 0) >= (ultimaCarga.get(m.producto_id) || 0)
      )
      .map((m) => m.producto_id)
  );

  const veces = new Map();
  for (const f of filas) veces.set(codigoNorm(f.codigo), (veces.get(codigoNorm(f.codigo)) || 0) + 1);

  const vistos = new Set();
  for (const f of filas) {
    const codigo = codigoNorm(f.codigo);
    if (!codigo || vistos.has(codigo)) continue;
    vistos.add(codigo);
    const nombre = String(f.descripcion || codigo).trim();
    const enWeb = porCodigo.get(codigo) || [];
    if (enWeb.length > 1 || veces.get(codigo) > 1) {
      r.codigosRepetidos.push({ codigo, nombre });
      continue;
    }
    const existencia = Number(f.existencia);
    const base = { codigo, nombre, departamento: String(f.departamento || ''), eleventa: existencia };
    if (!enWeb.length) {
      r.nuevos.push({ ...base, costo: round2(f.pcosto || 0), precioEleventa: round2(f.pventa || 0) });
      continue;
    }
    const { id, p } = enWeb[0];
    // Uso interno o borrado en la web: no se vende, no se toca.
    if (p.activo === false) continue;
    const precioEleventa = round2(f.pventa || 0);
    const costoEleventa = round2(f.pcosto || 0);
    if (precioEleventa !== round2(p.precio_venta) || costoEleventa !== round2(p.precio_compra)) {
      r.precios.push({
        ...base,
        costoEleventa,
        costoWeb: round2(p.precio_compra || 0),
        precioEleventa,
        precioWeb: round2(p.precio_venta || 0),
      });
    }
    if (existencia === -1) {
      if (!sinExistencias(f)) r.noLlevanInventario.push({ ...base, web: Number(p.stock_actual) || 0 });
      continue;
    }
    // Los paquetes se descuentan de sus vacunas; baños, pruebas y servicios no llevan existencias.
    if (sinExistencias(f) || p.esKit || !Number.isFinite(existencia)) continue;
    if (usaOtraUnidad(p)) {
      r.otraUnidad.push({ ...base, web: Number(p.stock_actual) || 0, unidad: String(p.unidad_medida || '') });
      continue;
    }
    const antes = Number(p.stock_actual) || 0;
    const despues = Math.max(0, existencia);
    const fila = { ...base, id, antes, despues };
    if (existencia < 0) r.negativos.push(fila);
    if (antes === despues) r.iguales += 1;
    else if (conMovWeb.has(id) && !incluirConMovimientos) r.conMovimientosWeb.push(fila);
    else r.cambios.push(fila);
  }

  for (const [codigo, lista] of porCodigo) {
    for (const { p } of lista) {
      if (p.origenPdv !== 'eleventa' || p.activo === false) continue;
      r.esperados += 1;
      if (vistos.has(codigo)) r.encontrados += 1;
      else r.yaNoEstan.push({ codigo, nombre: p.nombre, web: Number(p.stock_actual) || 0 });
    }
  }
  return r;
}

/** Horas entre la última venta de Eleventa (hora de Monterrey, UTC-6 sin horario de verano) y `ahora`. */
export function horasDesdeUltimaVenta(ultimaVenta, ahora = new Date()) {
  const m = String(ultimaVenta || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  if (!m) return null;
  return (ahora.getTime() - Date.parse(`${m[1]}T${m[2]}-06:00`)) / 3600000;
}

/** Motivos para NO escribir. Vacío = se puede aplicar. */
export function razonesParaNoAplicar(
  r,
  ultimaVenta,
  { ahora = new Date(), permitirCopiaVieja = false, minimo = 0.9 } = {}
) {
  const razones = [];
  if (!r.esperados) razones.push('La web no tiene productos cargados desde Eleventa.');
  else if (r.encontrados / r.esperados < minimo)
    razones.push(`La copia solo trae ${r.encontrados} de ${r.esperados} productos: parece incompleta o de otra caja.`);
  const horas = horasDesdeUltimaVenta(ultimaVenta, ahora);
  if (!permitirCopiaVieja) {
    if (horas == null) razones.push('No se sabe de cuándo es la copia: falta la fecha de la última venta.');
    else if (horas > 72 || horas < -1)
      razones.push(`La última venta de la copia es ${ultimaVenta}: no es la copia del día del cambio.`);
  }
  return razones;
}

/**
 * Decisión de Luis (2026-12-23): en la web se cobra lo MISMO que en Eleventa. La importación del 2026-09-01
 * había puesto +16%. Solo cambia lo que sigue con el precio importado; lo editado a mano se respeta.
 *
 * @param {object[]} filas `productos` de pdv-extract.json (copia nueva)
 * @param {object[]} importados `productos` de import-payload.json: lo que se cargó el 2026-09-01
 * @param {Record<string, object>} productosWeb Katzen/Inventario/Productos
 * @param {Record<string, object>} serviciosWeb Katzen/ServiciosClinica
 */
export function compararPrecios(filas, importados, productosWeb, serviciosWeb) {
  const r = {
    cambios: [],
    iguales: 0,
    cambiadosAMano: [],
    otraUnidad: [],
    sinPrecio: [],
    costoMayor: [],
    codigosRepetidos: [],
  };
  const eleventa = new Map(filas.map((f) => [codigoNorm(f.codigo), round2(f.pventa || 0)]));
  const importado = new Map(importados.map((p) => [codigoNorm(p.pdvCodigo), round2(p.precio_venta)]));
  const items = [];
  for (const [id, p] of Object.entries(productosWeb || {})) {
    if (p?.origenPdv !== 'eleventa' || p.activo === false) continue;
    items.push({ ruta: `Katzen/Inventario/Productos/${id}`, tipo: 'Producto', codigo: codigoNorm(p.pdvCodigo), p });
  }
  for (const [id, s] of Object.entries(serviciosWeb || {})) {
    if (!s || s.activo === false) continue;
    // Importado como servicio, o pasado con «Revisar y mover».
    const codigo = codigoNorm(s.pdvCodigo || productosWeb?.[s.origenProductoId]?.pdvCodigo);
    if (codigo) items.push({ ruta: `Katzen/ServiciosClinica/${id}`, tipo: 'Servicio', codigo, p: s });
  }
  const veces = new Map();
  for (const i of items) veces.set(i.tipo + i.codigo, (veces.get(i.tipo + i.codigo) || 0) + 1);

  for (const { ruta, tipo, codigo, p } of items) {
    const antes = round2(p.precio_venta || 0);
    const despues = eleventa.get(codigo);
    const fila = { ruta, tipo, codigo, nombre: String(p.nombre || codigo), antes, despues };
    if (veces.get(tipo + codigo) > 1) r.codigosRepetidos.push(fila);
    else if (!(despues > 0)) r.sinPrecio.push(fila);
    else if (antes === despues) r.iguales += 1;
    else if (tipo === 'Producto' && usaOtraUnidad(p)) r.otraUnidad.push(fila);
    else if (antes !== importado.get(codigo)) r.cambiadosAMano.push(fila);
    else {
      const costo = round2((tipo === 'Producto' ? p.precio_compra : p.precio_costo) || 0);
      if (costo >= despues) r.costoMayor.push({ ...fila, costo });
      r.cambios.push({ ...fila, costo });
    }
  }
  return r;
}

/** Solo precio (y el margen del producto, que sale de él). Nunca existencias ni costos. */
export function armarEscrituraPrecios(cambios, ahora) {
  const updates = {};
  for (const c of cambios) {
    updates[`${c.ruta}/precio_venta`] = c.despues;
    updates[`${c.ruta}/updated_at`] = ahora;
    if (c.tipo === 'Producto')
      updates[`${c.ruta}/margen_ganancia`] = c.costo > 0 ? round2(((c.despues - c.costo) / c.costo) * 100) : 0;
  }
  return updates;
}

/** Escritura única: solo `stock_actual`, `updated_at` y un movimiento por producto. */
export function armarEscritura(cambios, { ahora, motivo, nuevoId }) {
  const updates = {};
  for (const c of cambios) {
    const base = `Katzen/Inventario/Productos/${c.id}`;
    updates[`${base}/stock_actual`] = c.despues;
    updates[`${base}/updated_at`] = ahora;
    const id = nuevoId();
    updates[`Katzen/Inventario/Movimientos/${id}`] = {
      id,
      tipo: 'ajuste',
      producto_id: c.id,
      cantidad: c.despues,
      cantidad_anterior: c.antes,
      cantidad_nueva: c.despues,
      motivo,
      observaciones: '',
      costo_unitario: 0,
      costo_total: 0,
      usuario_responsable_id: '',
      origenPdv: 'eleventa',
      created_at: ahora,
    };
  }
  return updates;
}

/** Regresa solo lo que nadie ha movido desde que se aplicó. */
export function armarDeshacer(cambios, productosWeb) {
  const regresar = [];
  const movidos = [];
  for (const c of cambios) {
    const p = productosWeb?.[c.id];
    if (p && (Number(p.stock_actual) || 0) === c.despues) regresar.push({ ...c, antes: c.despues, despues: c.antes });
    else movidos.push(c);
  }
  return { regresar, movidos };
}

/** CSV para Excel: con BOM (acentos) y códigos largos como texto. */
export function csv(columnas, filas) {
  const celda = (v, k) => {
    let s = v == null ? '' : String(v);
    if (k === 'codigo' && /^\d+$/.test(s)) s = `="${s}"`;
    else if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [columnas.map(([, t]) => t), ...filas.map((f) => columnas.map(([k]) => celda(f[k], k)))];
  return '\ufeff' + lineas.map((l) => l.join(',')).join('\r\n') + '\r\n';
}
