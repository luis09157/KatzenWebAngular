/**
 * Spec 064 — a dónde va cada renglón de Eleventa y qué cambia en la web. Sin Firebase ni disco.
 *
 * Pedido de Luis (2026-12-29): traer productos, inventario y costos; los servicios (domicilio, consulta…)
 * van en Servicios, no como producto.
 */
import { codigoNorm, round2, usaOtraUnidad } from './existencias.lib.mjs';

export const DESTINOS = {
  producto: 'Producto en venta',
  vacuna: 'Vacuna',
  paquete: 'Paquete',
  servicio: 'Servicio',
  peluqueria: 'Tarifa de peluquería',
  pension: 'Tarifa de pensión',
  insumo: 'Insumo (no se vende)',
  equipo: 'Mobiliario y equipo',
};

/** Se cobran por monto: en Eleventa van a $100 «por cantidad». En la web, precio 0 = pide el monto. */
const PRECIO_VARIABLE = new Set(['SD01', 'LAFE', 'KTZ002', 'KTZ050', 'G001']);

/** El mismo servicio está dos veces en Eleventa: se queda el bien escrito. */
const DUPLICADOS = { VAC012: 'VAC014' };

/** En la web ya existe con otro nombre: no se crea dos veces. */
const NOMBRE_EN_WEB = { KTZ001: 'Consulta General', KTZ0019: 'Radiografías Toma Extra' };

/** Solo ortografía; los códigos no cambian. */
const NOMBRES = {
  KTZ002: 'Aplicación de medicamento',
  VAC009: 'Desparasitación cachorro',
  VAC010: 'Desparasitación perro chico o gato (0-10 kg)',
  VAC011: 'Desparasitación perro mediano (10.1-15 kg)',
  VAC014: 'Desparasitación perro grande (15.1-30 kg)',
  VAC013: 'Desparasitación perro gigante (>30 kg)',
  EMAX001: 'Examen coproparasitoscópico',
  EXAM003: 'Examen dermatológico (citología, impronta, tricograma)',
  KTZ014: 'Hospitalización perro chico o gato (0-10 kg)',
  KTZ015: 'Hospitalización perro mediano (10.1-15 kg)',
  KTZ016: 'Hospitalización perro grande (15.1-30 kg)',
  KTZ017: 'Hospitalización perro gigante (>30 kg)',
  SANGRE2: 'Química sanguínea completa',
  RADIOGRAFIAGDE: 'Radiografía grande 2T',
  RADIOGRAFIAMED: 'Radiografía mediana 2T',
  RADIOGRAFÍASCHICAS: 'Radiografía chica 2T',
  KTZ0019: 'Radiografía, toma extra',
  KTZ020: 'Sedación (xilacina)',
  KTZ021: 'Tranquilización (zolazepam/tiletamina)',
  VETLAB02: 'Perfil geriátrico (PCR, fructosamina, electrolitos y SDMA)',
  SD01: 'Servicio a domicilio',
  LAFE: 'Servicio de cremación',
  KTZ029: 'OSH Gigante (+30kg)',
};

/** Celda de la tabla de Peluquería de la web (tamaño × pelo × corte). */
export const TARIFA_BANIO = {
  BACO001: ['pequeno', 'corto'],
  BACO002: ['pequeno', 'largo'],
  BACO003: ['pequeno', 'conCorte'],
  BACO004: ['mediano', 'corto'],
  BACO005: ['mediano', 'largo'],
  BACO006: ['mediano', 'conCorte'],
  BACO007: ['grande', 'corto'],
  BACO008: ['grande', 'largo'],
  BACO009: ['grande', 'conCorte'],
  BACO010: ['xl', 'corto'],
  BACO011: ['xl', 'largo'],
  BACO012: ['xl', 'conCorte'],
  BACO013: ['gato', 'corto'],
  BACO014: ['gato', 'largo'],
};
export const TARIFA_PENSION = { KTZ009: 'pequeno', KTZ010: 'mediano', KTZ011: 'grande', KTZ012: 'gigante' };

const sinAcentos = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Departamentos de Eleventa: 2 Consultorio, 7 Grooming, 8 Paquetes, 13 UsoInterno, 14 Equipo, 15 Material e insumos. */
export function destinoDe(f) {
  const codigo = codigoNorm(f.codigo);
  const dept = Number(f.dept);
  const nombre = sinAcentos(f.descripcion);
  if (String(f.componentes || '').trim()) return 'paquete';
  if (dept === 14 || /^ui /.test(nombre)) return 'equipo';
  if (dept === 13 || dept === 15 || /^m[it] /.test(nombre)) return 'insumo';
  if (TARIFA_BANIO[codigo] || ['B1', 'B2', 'B01'].includes(codigo)) return 'peluqueria';
  if (TARIFA_PENSION[codigo]) return 'pension';
  if (/^vacuna /.test(nombre)) return 'vacuna';
  if (dept === 2 || dept === 7) return 'servicio';
  return 'producto';
}

export function tipoServicio(nombre) {
  const n = sinAcentos(nombre);
  if (/^consulta/.test(n)) return 'consulta';
  if (
    /radiograf|ultrason|ecocardio|snap|examen|biometr|citolog|hisopado|quimica|^perfil|sdma|fructosamina|cultivo|cushing/.test(
      n
    )
  )
    return 'diagnostico';
  if (/cremaci|domicilio|carta de/.test(n)) return 'otro';
  return 'procedimiento';
}

export function tipoEquipo(nombre) {
  const n = sinAcentos(nombre);
  if (/clima|computadora|microondas|impresora|celular|camaras|abanico|frigobar|mercado point|extension/.test(n))
    return 'electronico';
  if (/estetica|rasurar|rasuradora|secadora|deslanador|navaja|banera|correa|brazo de aseo/.test(n)) return 'peluqueria';
  if (
    /bascula|baunometro|ambu|clamp|microscopio|lampara de wood|portasueros|estetoscopio|laser|posicionador|endotraqueal|cavitron|glucometro|ultrasonido|mesa de exploracion|libro diagnostico/.test(
      n
    )
  )
    return 'medico';
  if (/mesa|banco|asiento|estante|panel|perchero|pizarron|jabonera|bote|tapete/.test(n)) return 'mobiliario';
  return 'otro';
}

export function categoriaDe(destino, f) {
  if (destino === 'vacuna' || destino === 'paquete') return 'vacuna';
  const n = sinAcentos(f.descripcion);
  const dept = Number(f.dept);
  if (/^snap /.test(n)) return 'diagnostico';
  if (destino === 'insumo') {
    if (/paliacate|colonia|cool care|herbalvet/.test(n)) return 'peluqueria';
    if (/tiras/.test(n)) return 'diagnostico';
    return dept === 13 ? 'medicamento' : 'quirurgico';
  }
  // Premios, botanas y leches son alimento aunque en Eleventa estén en Petshop o Farmacia.
  if (dept === 3 || /^(yummy|snack|carnaza|carry outs|crema de cacahuate|aceite de salmon|leche para|growlac)/.test(n))
    return 'alimento';
  if (dept === 12) return 'medicamento';
  if (/^(shampoo|fragancia|espuma|limpiador de patitas|toallitas)/.test(n)) return 'peluqueria';
  return 'accesorio';
}

/** Una prueba SNAP es un servicio, pero gasta un kit que sí se cuenta. */
export const gastaKit = (f) => destinoDe(f) === 'servicio' && Number(f.existencia) >= 0;

export function componentes(raw) {
  return String(raw || '')
    .split(/[;,\n]/)
    .map((t) => t.trim().split('='))
    .filter(([c]) => c)
    .map(([c, n]) => ({ codigo: codigoNorm(c), cantidad: Number(n) || 1 }));
}

/** Todo lo que se decide de un renglón, sin mirar la web. */
export function planDeFila(f) {
  const codigo = codigoNorm(f.codigo);
  const destino = destinoDe(f);
  const variable = destino === 'servicio' && PRECIO_VARIABLE.has(codigo);
  const llevaExistencia = Number(f.existencia) !== -1 && ['producto', 'vacuna', 'insumo'].includes(destino);
  return {
    codigo,
    destino,
    nombre:
      NOMBRES[codigo] ||
      String(f.descripcion || codigo)
        .replace(/\s+/g, ' ')
        .trim(),
    nombreEleventa: String(f.descripcion || '').trim(),
    departamento: String(f.departamento || ''),
    precio: variable ? 0 : round2(f.pventa || 0),
    variable,
    costo: round2(f.pcosto || 0),
    existencia: llevaExistencia || gastaKit(f) ? Math.max(0, Number(f.existencia) || 0) : null,
    minimo: Number(f.invMinimo) || 0,
    kit: componentes(f.componentes),
    gastaKit: gastaKit(f),
    duplicadoDe: DUPLICADOS[codigo] || '',
    fila: f,
  };
}

/** Realtime Database devuelve las llaves ordenadas: se compara sin importar el orden. */
export const igual = (a, b) => canon(a) === canon(b);
const canon = (v) =>
  JSON.stringify(v ?? null, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x
  );

const MOTIVO = 'Existencia traída de Eleventa';
const PRODUCTOS = 'Katzen/Inventario/Productos';
const SERVICIOS = 'Katzen/ServiciosClinica';
const EQUIPO = 'Katzen/Finanzas/Equipo';
const TARIFAS = 'Katzen/Finanzas/TarifasPeluqueria';

/**
 * @param {object[]} filas  copia nueva de Eleventa
 * @param {object} web      { productos, servicios, movimientos, tarifas }
 * @param {object[]} importados lo que se cargó en septiembre: distingue lo editado a mano
 * @param {{ahora:string, nuevoId:(tipo:string,codigo:string)=>string}} o
 * @returns {{updates:Record<string,unknown>, renglones:object[], soloWeb:object[]}}
 */
export function armarMigracion(filas, web, importados, { ahora, nuevoId, reemplazarExistencias = false }) {
  const updates = {};
  const productos = web.productos || {};
  const servicios = web.servicios || {};
  const precioImportado = new Map((importados || []).map((p) => [codigoNorm(p.pdvCodigo), round2(p.precio_venta)]));
  const nombreImportado = new Map(
    (importados || []).map((p) => [codigoNorm(p.pdvCodigo), String(p.nombre || '').trim()])
  );

  const categoriaImportada = new Map((importados || []).map((p) => [codigoNorm(p.pdvCodigo), p.categoria]));

  const prodPorCodigo = new Map();
  for (const [id, p] of Object.entries(productos)) {
    const c = codigoNorm(p?.pdvCodigo || p?.codigo_barras);
    if (!c) continue;
    prodPorCodigo.set(c, [...(prodPorCodigo.get(c) || []), { id, p }]);
  }
  const servPorCodigo = new Map();
  const servPorNombre = new Map();
  for (const [id, s] of Object.entries(servicios)) {
    if (!s || s.activo === false) continue;
    const c = codigoNorm(s.pdvCodigo || productos[s.origenProductoId]?.pdvCodigo);
    if (c && !servPorCodigo.has(c)) servPorCodigo.set(c, { id, s });
    servPorNombre.set(sinAcentos(s.nombre), { id, s });
  }
  // Ventas o entradas hechas en la web después de la última carga: Eleventa no las conoce.
  const carga = new Map();
  const movs = Object.values(web.movimientos || {}).filter((m) => m?.producto_id);
  for (const m of movs)
    if (m.origenPdv === 'eleventa')
      carga.set(m.producto_id, Math.max(carga.get(m.producto_id) || 0, Date.parse(m.created_at) || 0));
  const movidos = new Set(
    movs
      .filter((m) => m.origenPdv !== 'eleventa' && (Date.parse(m.created_at) || 0) >= (carga.get(m.producto_id) || 0))
      .map((m) => m.producto_id)
  );

  const ultimaMigracion = Math.max(
    0,
    ...movs.filter((m) => m.motivo === MOTIVO).map((m) => Date.parse(m.created_at) || 0)
  );

  const poner = (ruta, actual, campos) => {
    let n = 0;
    for (const [k, v] of Object.entries(campos)) {
      if (igual(actual?.[k], v)) continue;
      updates[`${ruta}/${k}`] = v;
      n += 1;
    }
    if (n) updates[`${ruta}/updated_at`] = ahora;
    return n;
  };
  // `pdvPrecio` es el último precio traído de Eleventa: permite correr esto otra vez el día del cambio.
  const precioFinal = (codigo, registro, nuevo) => {
    const a = round2(registro?.precio_venta || 0);
    if (a === nuevo) return { precio: a, manual: false };
    const traido = registro?.pdvPrecio ?? precioImportado.get(codigo);
    return traido != null && a !== traido ? { precio: a, manual: true } : { precio: nuevo, manual: false };
  };
  const movimiento = (productoId, antes, despues) => {
    const id = nuevoId('movimiento', productoId);
    updates[`Katzen/Inventario/Movimientos/${id}`] = {
      id,
      tipo: 'ajuste',
      producto_id: productoId,
      cantidad: despues,
      cantidad_anterior: antes,
      cantidad_nueva: despues,
      motivo: MOTIVO,
      observaciones: '',
      costo_unitario: 0,
      costo_total: 0,
      usuario_responsable_id: '',
      origenPdv: 'eleventa',
      created_at: ahora,
    };
  };

  const equipoYa = new Set(Object.values(web.equipo || {}).map((x) => codigoNorm(x?.pdvCodigo)));
  const renglones = [];
  const vistos = new Set();
  const usados = new Set();
  for (const f of filas) {
    const plan = planDeFila(f);
    const { codigo, destino } = plan;
    if (!codigo || vistos.has(codigo)) continue;
    vistos.add(codigo);
    const enWeb = prodPorCodigo.get(codigo) || [];
    const actual = enWeb.length === 1 ? enWeb[0] : null;
    const r = { ...plan, web: actual?.p || null, acciones: [], avisos: [] };
    renglones.push(r);
    if (enWeb.length > 1) {
      r.avisos.push('Código repetido en la web: no se toca');
      continue;
    }
    if (plan.duplicadoDe) {
      r.acciones.push(`Repetido de ${plan.duplicadoDe}: no se crea`);
      if (actual && actual.p.activo !== false) poner(`${PRODUCTOS}/${actual.id}`, actual.p, { activo: false });
      continue;
    }

    if (destino === 'servicio') {
      const porOrigen = servPorCodigo.get(codigo);
      const hallado =
        porOrigen ||
        servPorNombre.get(sinAcentos(NOMBRE_EN_WEB[codigo])) ||
        servPorNombre.get(sinAcentos(plan.nombre)) ||
        servPorNombre.get(sinAcentos(plan.nombreEleventa));
      if (hallado) {
        const pf = plan.variable ? { precio: 0, manual: false } : precioFinal(codigo, hallado.s, plan.precio);
        // La importación vieja dejó cirugías y corte de uñas como «consulta», que la caja usa como atajo.
        const tipo = tipoServicio(plan.nombre);
        const tipoMal = hallado.s.tipo !== tipo && ['consulta', 'domicilio'].includes(hallado.s.tipo);
        usados.add(hallado.id);
        r.precioWeb = round2(hallado.s.precio_venta || 0);
        if (pf.manual) r.avisos.push(`Precio puesto a mano en la web (${r.precioWeb}): se respeta`);
        const n = poner(`${SERVICIOS}/${hallado.id}`, hallado.s, {
          nombre: [nombreImportado.get(codigo), plan.nombreEleventa].includes(String(hallado.s.nombre || '').trim())
            ? plan.nombre
            : hallado.s.nombre,
          precio_venta: pf.precio,
          ...(plan.costo > 0 ? { precio_costo: plan.costo } : {}),
          ...(tipoMal ? { tipo } : {}),
          ...(codigo === 'SD01' ? { esDomicilio: true } : {}),
          pdvCodigo: codigo,
          pdvPrecio: plan.precio,
        });
        r.acciones.push(n ? 'Actualizar servicio' : 'Sin cambios');
      } else {
        const id = nuevoId('servicio', codigo);
        updates[`${SERVICIOS}/${id}`] = {
          id,
          nombre: plan.nombre,
          tipo: tipoServicio(plan.nombre),
          esDomicilio: codigo === 'SD01',
          precio_venta: plan.precio,
          precio_costo: plan.costo,
          aplicaIva: true,
          tasaIva: 16,
          notas: '',
          origenPdv: 'eleventa',
          pdvCodigo: codigo,
          pdvPrecio: plan.precio,
          ...(actual ? { origenProductoId: actual.id } : {}),
          activo: true,
          created_at: ahora,
          updated_at: ahora,
        };
        r.acciones.push('Crear servicio');
      }
      if (!plan.gastaKit) {
        if (actual && actual.p.activo !== false) {
          poner(`${PRODUCTOS}/${actual.id}`, actual.p, { activo: false, movidoA: 'catalogo_nuevo', movidoEn: ahora });
          r.acciones.push('Quitar de Inventario');
        }
        continue;
      }
      // El kit de la prueba sigue contándose en Inventario, sin venderse.
    }
    if (destino === 'peluqueria' || destino === 'pension') {
      if (actual && actual.p.activo !== false) {
        poner(`${PRODUCTOS}/${actual.id}`, actual.p, { activo: false, movidoA: destino, movidoEn: ahora });
        r.acciones.push('Quitar de Inventario');
      }
      const celda = TARIFA_BANIO[codigo];
      if (celda) {
        const hoy = Number(web.tarifas?.filas?.[celda[0]]?.[celda[1]]) || 0;
        r.precioWeb = hoy;
        if (!hoy) {
          updates[`${TARIFAS}/filas/${celda[0]}/${celda[1]}`] = plan.precio;
          r.acciones.push('Poner tarifa en Peluquería');
        } else if (hoy !== plan.precio) r.avisos.push(`Peluquería ya tiene ${hoy}: se respeta`);
      }
      if (!r.acciones.length) r.acciones.push('Ya está');
      continue;
    }
    if (destino === 'equipo') {
      if (actual && actual.p.activo !== false) poner(`${PRODUCTOS}/${actual.id}`, actual.p, { activo: false });
      // Va a Finanzas > Mobiliario y equipo (spec 159). Si ya está ahí, manda lo que se edite en la web.
      if (equipoYa.has(codigo)) r.acciones.push('Ya está');
      else {
        const id = nuevoId('equipo', codigo);
        updates[`${EQUIPO}/${id}`] = {
          id,
          nombre: plan.nombre.replace(/^ui /i, ''),
          tipo: tipoEquipo(plan.nombre),
          piezas: Math.max(0, Math.round(Number(f.existencia) || 0)),
          costo: plan.costo,
          fechaCompra: '',
          estado: 'en_uso',
          notas: '',
          activo: true,
          pdvCodigo: codigo,
          origenPdv: 'eleventa',
          created_at: ahora,
          updated_at: ahora,
        };
        r.acciones.push('Pasar a Mobiliario y equipo');
      }
      continue;
    }

    // Productos, vacunas, paquetes, insumos y kits de prueba.
    // Lo que la clínica marcó en la web como de uso interno se queda como insumo.
    const seVende = destino !== 'insumo' && destino !== 'servicio' && actual?.p.usoInterno !== true;
    const nombre = destino === 'servicio' ? `Kit ${plan.nombre}` : plan.nombre;
    if (!actual) {
      const id = nuevoId('producto', codigo);
      const stock = plan.existencia ?? 0;
      updates[`${PRODUCTOS}/${id}`] = {
        id,
        codigo_barras: codigo,
        pdvCodigo: codigo,
        origenPdv: 'eleventa',
        pdvPrecio: seVende ? plan.precio : 0,
        nombre,
        descripcion: '',
        categoria: categoriaDe(destino, f),
        subcategoria: plan.departamento,
        marca: '',
        presentacion: '',
        unidad_medida: 'unidad',
        stock_actual: stock,
        stock_minimo: plan.minimo,
        stock_maximo: Number(f.invMaximo) || 0,
        punto_reorden: 0,
        ubicacion_almacen: '',
        requiere_refrigeracion: destino === 'vacuna',
        fecha_caducidad_alerta_dias: 30,
        precio_compra: plan.costo,
        precio_venta: seVende ? plan.precio : 0,
        margen_ganancia: seVende && plan.costo > 0 ? round2(((plan.precio - plan.costo) / plan.costo) * 100) : 0,
        iva_aplicable: seVende,
        tasa_iva: seVende ? 16 : 0,
        proveedor_principal_id: '',
        proveedores_alternos: [],
        requiere_receta: false,
        controlado: false,
        activo: true,
        visiblePos: seVende,
        esKit: plan.kit.length > 0,
        ...(plan.kit.length ? { kitComponentes: plan.kit } : {}),
        created_at: ahora,
        updated_at: ahora,
      };
      if (stock > 0) movimiento(id, 0, stock);
      r.acciones.push(seVende ? 'Crear producto' : 'Crear insumo');
      continue;
    }
    const p = actual.p;
    const ruta = `${PRODUCTOS}/${actual.id}`;
    const eraOculto = p.activo === false;
    // Oculto a propósito en la web (no por la importación): no se revive solo.
    if (eraOculto && (p.pdvPrecio != null || (seVende && p.visiblePos !== false))) {
      r.avisos.push('Está borrado en la web: no se revive');
      continue;
    }
    if (usaOtraUnidad(p)) {
      r.avisos.push('La web lo lleva en otra unidad (ml, tabletas): revisar a mano');
      continue;
    }
    const campos = { visiblePos: seVende, precio_compra: plan.costo, pdvPrecio: seVende ? plan.precio : 0 };
    if (!seVende)
      Object.assign(campos, {
        activo: true,
        precio_venta: 0,
        iva_aplicable: false,
        tasa_iva: 0,
        categoria: categoriaDe(destino, f),
      });
    else {
      const pf = precioFinal(codigo, p, plan.precio);
      r.precioWeb = round2(p.precio_venta || 0);
      if (pf.manual) r.avisos.push(`Precio puesto a mano en la web (${r.precioWeb}): se respeta`);
      campos.precio_venta = pf.precio;
      campos.margen_ganancia = plan.costo > 0 ? round2(((pf.precio - plan.costo) / plan.costo) * 100) : 0;
    }
    // Nombre nuevo solo si nadie lo cambió en la web.
    if (String(p.nombre || '').trim() === nombreImportado.get(codigo) && nombre !== p.nombre) campos.nombre = nombre;
    // La categoría se corrige igual: solo si sigue como la dejó la importación.
    if (seVende && p.categoria === categoriaImportada.get(codigo)) campos.categoria = categoriaDe(destino, f);
    if (plan.kit.length) Object.assign(campos, { esKit: true, kitComponentes: plan.kit });
    const antes = Number(p.stock_actual) || 0;
    r.existenciaWeb = antes;
    if (plan.existencia != null && antes !== plan.existencia) {
      // Luis (2026-12-29): el inventario de la web no vale, manda Eleventa. Solo se cuida lo movido después de migrar.
      if (!reemplazarExistencias && p.pdvPrecio != null && movidos.has(actual.id))
        r.avisos.push('Tuvo movimientos en la web: contar antes de cambiar la existencia');
      else {
        campos.stock_actual = plan.existencia;
        movimiento(actual.id, antes, plan.existencia);
      }
    }
    const n = poner(ruta, p, campos);
    r.acciones.push(
      !n ? 'Sin cambios' : seVende ? 'Actualizar producto' : eraOculto ? 'Mostrar como insumo' : 'Actualizar insumo'
    );
  }

  // Lo que Eleventa ya no tiene se da de baja (activo: false): no se borra y se puede regresar.
  const soloWeb = [];
  for (const [id, p] of Object.entries(productos)) {
    const codigo = codigoNorm(p?.pdvCodigo || p?.codigo_barras);
    if (!p || p.activo === false || vistos.has(codigo)) continue;
    // Nacido en la web después de migrar: es de verdad y se queda.
    const nuevoEnWeb = !p.pdvCodigo && !!ultimaMigracion && (Date.parse(p.created_at) || 0) > ultimaMigracion;
    if (!nuevoEnWeb) poner(`${PRODUCTOS}/${id}`, p, { activo: false });
    soloWeb.push({ id, codigo, nombre: p.nombre, existencia: Number(p.stock_actual) || 0, baja: !nuevoEnWeb });
  }
  const serviciosSoloWeb = [];
  for (const [id, x] of Object.entries(servicios)) {
    if (!x || x.activo === false || usados.has(id)) continue;
    const c = codigoNorm(x.pdvCodigo || productos[x.origenProductoId]?.pdvCodigo);
    const baja = !!c || [...nombreImportado.values()].some((n) => sinAcentos(n) === sinAcentos(x.nombre));
    if (baja) poner(`${SERVICIOS}/${id}`, x, { activo: false });
    serviciosSoloWeb.push({ id, nombre: x.nombre, precio: round2(x.precio_venta || 0), baja });
  }
  return { updates, renglones, soloWeb, serviciosSoloWeb };
}

/** Valor que hay hoy en cada ruta que se va a escribir: con esto se deshace. */
export function valorEn(raiz, ruta) {
  return ruta.split('/').reduce((o, k) => (o == null ? null : (o[k] ?? null)), raiz);
}

/** Clientes, mascotas, usuarios y todo lo demás no se tocan: solo se puede escribir aquí. */
const PERMITIDO = [PRODUCTOS, SERVICIOS, EQUIPO, 'Katzen/Inventario/Movimientos', `${TARIFAS}/filas`];
export const rutasNoPermitidas = (updates) =>
  Object.keys(updates).filter((r) => !PERMITIDO.some((base) => r.startsWith(`${base}/`)));
