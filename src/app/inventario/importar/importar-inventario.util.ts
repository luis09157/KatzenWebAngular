/**
 * Spec 133 — importar la lista de productos (y lo que contaron) al inventario.
 *
 * Toma la tabla del archivo, reconoce las columnas por su encabezado, compara cada fila con el
 * catálogo actual y dice qué va a pasar ANTES de guardar: crear, actualizar existencia/precio,
 * sin cambios o error (con el motivo). Volver a importar el mismo archivo no duplica nada: lo que
 * ya quedó igual sale «sin cambios». Funciones puras: no tocan Firebase.
 */
import { CategoriaProducto, Producto, UnidadMedida } from '../../shared/inventario.models';
import { normalizarTextoBusqueda } from '../../core/utils/text-search.util';
import { Tabla, fechaDeSerieExcel } from './tabla-archivo.util';

export type CampoImport =
  | 'codigo'
  | 'nombre'
  | 'categoria'
  | 'precio_venta'
  | 'precio_compra'
  | 'existencia'
  | 'stock_minimo'
  | 'marca'
  | 'presentacion'
  | 'unidad'
  | 'ubicacion'
  | 'caducidad';

export const ETIQUETA_CAMPO: Record<CampoImport, string> = {
  codigo: 'Código',
  nombre: 'Nombre',
  categoria: 'Categoría',
  precio_venta: 'Precio de venta',
  precio_compra: 'Costo',
  existencia: 'Existencia',
  stock_minimo: 'Mínimo',
  marca: 'Marca',
  presentacion: 'Presentación',
  unidad: 'Unidad',
  ubicacion: 'Ubicación',
  caducidad: 'Caducidad',
};

/**
 * Encabezados que se reconocen (sin acentos, minúsculas). El orden importa: «contado» gana a
 * «existencia» cuando vienen las dos (la plantilla trae la del sistema y la contada).
 */
const SINONIMOS: Array<[CampoImport, string[]]> = [
  ['existencia', ['contado', 'conteo', 'cantidad contada', 'existencia contada', 'existencia real', 'fisico', 'inventario fisico']],
  ['existencia', ['existencia', 'existencias', 'cantidad', 'stock', 'stock actual', 'inventario', 'piezas', 'unidades', 'cant', 'cant.']],
  ['codigo', ['codigo', 'codigo de barras', 'cod. barras', 'cod barras', 'clave', 'sku', 'ean', 'upc', 'codigo producto', 'id producto']],
  ['nombre', ['nombre', 'producto', 'descripcion', 'nombre del producto', 'articulo', 'nombre producto']],
  ['categoria', ['categoria', 'departamento', 'tipo', 'familia', 'linea', 'grupo']],
  ['precio_venta', ['precio', 'precio venta', 'precio de venta', 'precio publico', 'precio al publico', 'p. venta', 'pventa', 'venta', 'precio final']],
  ['precio_compra', ['costo', 'precio compra', 'precio de compra', 'p. compra', 'pcompra', 'costo unitario', 'compra']],
  ['stock_minimo', ['minimo', 'stock minimo', 'existencia minima', 'inv. minimo', 'inv minimo']],
  ['marca', ['marca', 'laboratorio', 'fabricante']],
  ['presentacion', ['presentacion', 'contenido', 'tamano']],
  ['unidad', ['unidad', 'unidad de medida', 'u. medida', 'medida']],
  ['ubicacion', ['ubicacion', 'ubicacion almacen', 'anaquel', 'pasillo', 'estante', 'almacen']],
  ['caducidad', ['caducidad', 'fecha de caducidad', 'vence', 'vencimiento', 'fecha caducidad', 'caduca']],
];

/** Encabezado que NO es la existencia contada aunque se parezca (columna informativa de la plantilla). */
const IGNORAR = new Set(['existencia en sistema', 'en sistema', 'sistema', 'existencia sistema']);

export type MapaColumnas = Partial<Record<CampoImport, number>>;

export interface Encabezado {
  /** Índice de la fila de encabezados en la tabla. */
  fila: number;
  columnas: MapaColumnas;
}

function claveEncabezado(v: string): string {
  return normalizarTextoBusqueda(v).replace(/[:*]/g, '').replace(/\s+/g, ' ').trim();
}

/** Reconoce las columnas de una fila de encabezados. */
export function mapearEncabezados(fila: string[]): MapaColumnas {
  const mapa: MapaColumnas = {};
  const usadas = new Set<number>();
  for (const [campo, nombres] of SINONIMOS) {
    if (mapa[campo] !== undefined) continue;
    const i = fila.findIndex((c, idx) => !usadas.has(idx) && !IGNORAR.has(claveEncabezado(c)) && nombres.includes(claveEncabezado(c)));
    if (i >= 0) {
      mapa[campo] = i;
      usadas.add(i);
    }
  }
  return mapa;
}

/** Busca la fila de encabezados en las primeras 10 (algunos archivos traen título arriba). */
export function encontrarEncabezado(tabla: Tabla): Encabezado | null {
  let mejor: Encabezado | null = null;
  let puntos = 0;
  for (let i = 0; i < Math.min(10, tabla.length); i++) {
    const columnas = mapearEncabezados(tabla[i]);
    const n = Object.keys(columnas).length + (columnas.nombre !== undefined ? 1 : 0) + (columnas.codigo !== undefined ? 1 : 0);
    if (n > puntos) {
      puntos = n;
      mejor = { fila: i, columnas };
    }
  }
  if (!mejor || (mejor.columnas.nombre === undefined && mejor.columnas.codigo === undefined)) return null;
  return mejor;
}

/**
 * «$1,234.50», «1.234,50», «12 pzas» → número. Vacío → null. Texto sin número → NaN.
 */
export function leerNumero(valor: unknown): number | null {
  let t = String(valor ?? '').trim();
  if (!t) return null;
  t = t.replace(/[$\s]|mxn|pzas?|piezas?|unidades?/gi, '');
  if (!t) return NaN;
  const coma = t.lastIndexOf(',');
  const punto = t.lastIndexOf('.');
  if (coma > -1 && punto > -1) {
    // El separador que va al final es el decimal: «1,234.50» o «1.234,50».
    t = coma > punto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (coma > -1) {
    // «1,234» o «1,234,567» son miles; «12,5» es decimal.
    t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  }
  if (!/^-?\d*\.?\d+$/.test(t)) return NaN;
  return Number(t);
}

const CATEGORIAS: Array<[CategoriaProducto, string[]]> = [
  ['medicamento', ['medicamento', 'medicamentos', 'farmacia', 'medicina', 'medicinas', 'antibiotico', 'antibioticos', 'desparasitante', 'desparasitantes', 'antiparasitario', 'antiparasitarios']],
  ['vacuna', ['vacuna', 'vacunas', 'biologico', 'biologicos']],
  ['alimento', ['alimento', 'alimentos', 'croqueta', 'croquetas', 'comida', 'premios', 'snacks', 'golosinas', 'lata', 'latas']],
  ['peluqueria', ['peluqueria', 'estetica', 'shampoo', 'shampoos', 'grooming', 'bano', 'banos', 'higiene']],
  ['quirurgico', ['quirurgico', 'quirurgicos', 'cirugia', 'material de curacion', 'curacion', 'material medico', 'consumibles']],
  ['diagnostico', ['diagnostico', 'diagnosticos', 'laboratorio', 'pruebas', 'prueba rapida', 'pruebas rapidas', 'reactivos']],
  ['accesorio', ['accesorio', 'accesorios', 'juguete', 'juguetes', 'collar', 'collares', 'correa', 'correas', 'petshop', 'pet shop', 'otros', 'otro', 'varios', 'general']],
];

/** Texto libre → categoría del sistema; null si no se reconoce. */
export function leerCategoria(valor: unknown): CategoriaProducto | null {
  const k = normalizarTextoBusqueda(valor);
  if (!k) return null;
  for (const [cat, nombres] of CATEGORIAS) if (nombres.includes(k)) return cat;
  for (const [cat, nombres] of CATEGORIAS) if (nombres.some((n) => n.length > 3 && k.includes(n))) return cat;
  return null;
}

const UNIDADES: Array<[UnidadMedida, string[]]> = [
  ['unidad', ['unidad', 'unidades', 'pieza', 'piezas', 'pza', 'pzas', 'pz', 'u', 'und']],
  ['ml', ['ml', 'mililitro', 'mililitros']],
  ['gr', ['gr', 'g', 'gramo', 'gramos', 'grs']],
  ['kg', ['kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos']],
  ['litro', ['litro', 'litros', 'l', 'lt', 'lts']],
  ['caja', ['caja', 'cajas']],
  ['paquete', ['paquete', 'paquetes', 'paq']],
  ['tableta', ['tableta', 'tabletas', 'tab', 'pastilla', 'pastillas']],
  ['capsula', ['capsula', 'capsulas', 'cap']],
  ['frasco', ['frasco', 'frascos', 'bote', 'botella']],
  ['dosis', ['dosis']],
];

export function leerUnidad(valor: unknown): UnidadMedida | null {
  const k = normalizarTextoBusqueda(valor).replace(/\.$/, '');
  if (!k) return null;
  for (const [u, nombres] of UNIDADES) if (nombres.includes(k)) return u;
  return null;
}

/** «31/12/2027», «2027-12-31», «12/2027» o número de serie de Excel → «aaaa-mm-dd». */
export function leerFecha(valor: unknown): string | null {
  const t = String(valor ?? '').trim();
  if (!t) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  const valida = (y: number, m: number, d: number) => {
    const f = new Date(y, m - 1, d);
    return f.getFullYear() === y && f.getMonth() === m - 1 && f.getDate() === d ? `${y}-${p(m)}-${p(d)}` : null;
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) return valida(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m) {
    const y = +m[2];
    const mes = +m[1];
    return mes >= 1 && mes <= 12 ? valida(y, mes, new Date(y, mes, 0).getDate()) : null;
  }
  if (/^\d{4,6}(\.\d+)?$/.test(t)) return fechaDeSerieExcel(Number(t)) || null;
  return null;
}

/** Código comparable: mayúsculas y sin espacios. Los códigos con ceros a la izquierda se respetan. */
export function normalizarCodigo(v: unknown): string {
  return String(v ?? '').replace(/\s+/g, '').toUpperCase();
}

export function normalizarNombre(v: unknown): string {
  return normalizarTextoBusqueda(v).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface OpcionesImport {
  /** El mismo producto en dos filas (dos anaqueles): sumar lo contado. Si no, la segunda es error. */
  sumarRepetidos: boolean;
  /** Cambiar precio de venta y costo de los productos que ya existen. */
  actualizarPrecios: boolean;
  /** Para productos nuevos sin categoría o con una que no se reconoce. */
  categoriaPorDefecto: CategoriaProducto;
}

export const OPCIONES_IMPORT_DEFAULT: OpcionesImport = {
  sumarRepetidos: true,
  actualizarPrecios: false,
  categoriaPorDefecto: 'accesorio',
};

export type AccionImport = 'crear' | 'actualizar' | 'sin_cambios' | 'error';

/** Datos de un producto nuevo (lo que no viene se completa con los valores de su categoría). */
export interface NuevoProductoImport {
  codigo: string;
  nombre: string;
  categoria: CategoriaProducto;
  precio_venta: number;
  precio_compra: number;
  stock_minimo: number | null;
  marca: string;
  presentacion: string;
  unidad: UnidadMedida | null;
  ubicacion: string;
  caducidad: string | null;
}

export interface FilaPlan {
  /** Número de fila como lo ve la persona en Excel (1 = primera fila del archivo). */
  fila: number;
  accion: AccionImport;
  nombre: string;
  codigo: string;
  productoId?: string;
  /** Existencia que quedará (contada); null = no se toca. */
  existencia: number | null;
  existenciaAnterior?: number;
  nuevo?: NuevoProductoImport;
  /** Cambios de precio/costo para un producto que ya existe. */
  precios?: { precio_venta?: number; precio_compra?: number };
  /** Ubicación para un producto que ya existe y no tenía (no se pisa una que ya tenga). */
  ubicacion?: string;
  /** Lo que va a cambiar, en palabras. */
  cambios: string[];
  errores: string[];
  avisos: string[];
}

export interface ResumenPlan {
  crear: number;
  actualizar: number;
  sinCambios: number;
  errores: number;
  /** Piezas que se suman en total (nuevos + diferencias de conteo). */
  piezasNuevas: number;
}

export interface PlanImport {
  filas: FilaPlan[];
  columnas: MapaColumnas;
  /** Columnas que no se reconocieron (encabezados tal cual) — se ignoran. */
  ignoradas: string[];
  resumen: ResumenPlan;
  /** Problema que impide importar el archivo completo. */
  error?: string;
}

const MAX_CANTIDAD = 1_000_000;
const MAX_PRECIO = 1_000_000;

function redondear(n: number, d = 3): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/** Índice del catálogo actual para comparar rápido. */
export interface IndiceCatalogo {
  porCodigo: Map<string, Producto>;
  porNombre: Map<string, Producto[]>;
}

export function indexarCatalogo(productos: Producto[]): IndiceCatalogo {
  const porCodigo = new Map<string, Producto>();
  const porNombre = new Map<string, Producto[]>();
  for (const p of productos) {
    if (!p?.id) continue;
    for (const c of [p.codigo_barras, p.pdvCodigo]) {
      const k = normalizarCodigo(c);
      if (k && !porCodigo.has(k)) porCodigo.set(k, p);
    }
    const n = normalizarNombre(p.nombre);
    if (n) porNombre.set(n, [...(porNombre.get(n) || []), p]);
  }
  return { porCodigo, porNombre };
}

/**
 * Arma el plan completo. `productos` = catálogo actual (activos e inactivos, para no duplicar un
 * producto oculto).
 */
export function planearImportacion(tabla: Tabla, productos: Producto[], opciones: OpcionesImport = OPCIONES_IMPORT_DEFAULT): PlanImport {
  const vacio: ResumenPlan = { crear: 0, actualizar: 0, sinCambios: 0, errores: 0, piezasNuevas: 0 };
  const enc = encontrarEncabezado(tabla);
  if (!enc) {
    return {
      filas: [],
      columnas: {},
      ignoradas: [],
      resumen: vacio,
      error: 'No encontramos la fila de encabezados. La primera fila debe decir al menos «Nombre» o «Código» (y de preferencia «Existencia» y «Precio»). Descarga la plantilla para ver un ejemplo.',
    };
  }
  const col = enc.columnas;
  const ignoradas = tabla[enc.fila].filter((h, i) => h && !Object.values(col).includes(i));
  const indice = indexarCatalogo(productos);
  const celda = (fila: string[], campo: CampoImport) => (col[campo] === undefined ? '' : String(fila[col[campo]!] ?? '').trim());

  const filas: FilaPlan[] = [];
  /** clave del producto → fila del plan que lo lleva (para repetidos). */
  const vistos = new Map<string, FilaPlan>();

  for (let i = enc.fila + 1; i < tabla.length; i++) {
    const r = tabla[i] || [];
    if (r.every((c) => !String(c ?? '').trim())) continue;
    const nombre = celda(r, 'nombre');
    const codigo = celda(r, 'codigo');
    const fp: FilaPlan = { fila: i + 1, accion: 'error', nombre, codigo, existencia: null, cambios: [], errores: [], avisos: [] };
    filas.push(fp);

    if (!nombre && !codigo) {
      fp.errores.push('Falta el nombre o el código.');
      continue;
    }

    // Existencia contada
    const crudo = celda(r, 'existencia');
    const cant = leerNumero(crudo);
    if (cant !== null) {
      if (Number.isNaN(cant)) fp.errores.push(`La existencia «${crudo}» no es un número.`);
      else if (cant < 0) fp.errores.push('La existencia no puede ser negativa.');
      else if (cant > MAX_CANTIDAD) fp.errores.push('La existencia es demasiado grande; revisa la celda.');
      else fp.existencia = redondear(cant);
    }

    const leerPrecio = (campo: 'precio_venta' | 'precio_compra'): number | null => {
      const v = celda(r, campo);
      const n = leerNumero(v);
      if (n === null) return null;
      if (Number.isNaN(n) || n < 0 || n > MAX_PRECIO) {
        fp.errores.push(`${ETIQUETA_CAMPO[campo]} «${v}» no es válido.`);
        return null;
      }
      return redondear(n, 2);
    };
    const venta = leerPrecio('precio_venta');
    const costo = leerPrecio('precio_compra');

    // ¿Ya existe?
    const kCodigo = normalizarCodigo(codigo);
    const kNombre = normalizarNombre(nombre);
    let existente: Producto | undefined = kCodigo ? indice.porCodigo.get(kCodigo) : undefined;
    if (!existente && kNombre) {
      const mismos = indice.porNombre.get(kNombre) || [];
      if (mismos.length > 1) {
        fp.errores.push(`Hay ${mismos.length} productos que se llaman «${nombre}» en el sistema. Agrega su código para saber cuál es.`);
        continue;
      }
      if (mismos.length === 1) {
        if (kCodigo) {
          // Mismo nombre pero otro código: probablemente es otra presentación. Mejor no adivinar.
          fp.errores.push(`Ya existe «${mismos[0].nombre}» con el código ${mismos[0].codigo_barras || 'sin código'}. Si es el mismo, usa ese código; si es otro, cámbiale el nombre (por ejemplo, agrega la presentación).`);
          continue;
        }
        existente = mismos[0];
        fp.avisos.push('Se encontró por nombre (no traía código).');
      }
    }

    // Repetidos dentro del archivo
    const clave = existente?.id ? `id:${existente.id}` : kCodigo ? `c:${kCodigo}` : `n:${kNombre}`;
    const previa = vistos.get(clave);
    if (previa) {
      if (!opciones.sumarRepetidos) {
        fp.errores.push(`Este producto ya viene en la fila ${previa.fila}.`);
        continue;
      }
      if (fp.errores.length) continue;
      fp.accion = 'sin_cambios';
      fp.productoId = previa.productoId;
      if (fp.existencia !== null) {
        previa.existencia = redondear((previa.existencia ?? 0) + fp.existencia);
        previa.avisos.push(`Se sumaron ${fp.existencia} de la fila ${fp.fila}.`);
        fp.avisos.push(`Se sumó a la fila ${previa.fila}.`);
        fp.existencia = null;
      } else {
        fp.avisos.push(`Repetido de la fila ${previa.fila}; no trae existencia.`);
      }
      continue;
    }
    vistos.set(clave, fp);
    if (fp.errores.length) continue;

    if (existente) {
      fp.productoId = existente.id;
      fp.nombre = nombre || existente.nombre;
      fp.codigo = codigo || existente.codigo_barras || '';
      fp.existenciaAnterior = Number(existente.stock_actual) || 0;
      if (existente.activo === false) fp.avisos.push('Este producto está oculto del catálogo; se actualiza pero sigue oculto.');
      if (opciones.actualizarPrecios && (venta !== null || costo !== null)) {
        const nuevaVenta = venta ?? Number(existente.precio_venta) ?? 0;
        const nuevoCosto = costo ?? Number(existente.precio_compra) ?? 0;
        if (!(nuevaVenta > nuevoCosto)) {
          fp.errores.push(`El costo ($${nuevoCosto}) debe ser menor que el precio de venta ($${nuevaVenta}).`);
          continue;
        }
        const precios: FilaPlan['precios'] = {};
        if (venta !== null && venta !== Number(existente.precio_venta)) precios.precio_venta = venta;
        if (costo !== null && costo !== Number(existente.precio_compra)) precios.precio_compra = costo;
        if (Object.keys(precios).length) fp.precios = precios;
      }
      const ubic = celda(r, 'ubicacion');
      if (ubic && !String(existente.ubicacion_almacen || '').trim()) fp.ubicacion = ubic;
      fp.accion = 'actualizar';
      continue;
    }

    // Nuevo
    if (!nombre) {
      fp.errores.push(`No existe un producto con el código ${codigo}. Para darlo de alta escribe su nombre.`);
      continue;
    }
    if (nombre.length < 3) {
      fp.errores.push('El nombre debe tener al menos 3 letras.');
      continue;
    }
    if (venta === null || venta <= 0) {
      fp.errores.push('Producto nuevo: falta el precio de venta.');
      continue;
    }
    if (costo !== null && !(venta > costo)) {
      fp.errores.push(`El costo ($${costo}) debe ser menor que el precio de venta ($${venta}).`);
      continue;
    }
    const catTexto = celda(r, 'categoria');
    let categoria = leerCategoria(catTexto);
    if (!categoria) {
      categoria = opciones.categoriaPorDefecto;
      if (catTexto) fp.avisos.push(`Categoría «${catTexto}» no reconocida: se usará «${categoria}».`);
    }
    const minimo = leerNumero(celda(r, 'stock_minimo'));
    const unidadTexto = celda(r, 'unidad');
    const unidad = leerUnidad(unidadTexto);
    if (unidadTexto && !unidad) fp.avisos.push(`Unidad «${unidadTexto}» no reconocida: se usará la de la categoría.`);
    const cadTexto = celda(r, 'caducidad');
    const caducidad = leerFecha(cadTexto);
    if (cadTexto && !caducidad) fp.avisos.push(`Caducidad «${cadTexto}» no se entiende; no se guarda.`);
    fp.nuevo = {
      codigo,
      nombre,
      categoria,
      precio_venta: venta,
      precio_compra: costo ?? 0,
      stock_minimo: minimo !== null && !Number.isNaN(minimo) && minimo >= 0 ? redondear(minimo) : null,
      marca: celda(r, 'marca'),
      presentacion: celda(r, 'presentacion'),
      unidad,
      ubicacion: celda(r, 'ubicacion'),
      caducidad,
    };
    if (!codigo) fp.avisos.push('Sin código: se le asigna uno interno (puedes imprimir su etiqueta).');
    fp.accion = 'crear';
  }

  // Cambios en palabras y resumen (después de sumar repetidos).
  const resumen = { ...vacio };
  for (const fp of filas) {
    if (fp.accion === 'error' || fp.errores.length) {
      fp.accion = 'error';
      resumen.errores++;
      continue;
    }
    if (fp.accion === 'crear') {
      fp.cambios.push(`Alta con ${fp.existencia ?? 0} en existencia, $${fp.nuevo!.precio_venta}`);
      resumen.crear++;
      resumen.piezasNuevas += fp.existencia ?? 0;
      continue;
    }
    if (fp.accion === 'actualizar') {
      const antes = fp.existenciaAnterior ?? 0;
      if (fp.existencia !== null && fp.existencia !== antes) {
        fp.cambios.push(`Existencia ${antes} → ${fp.existencia}`);
        resumen.piezasNuevas += fp.existencia - antes;
      }
      if (fp.precios?.precio_venta !== undefined) fp.cambios.push(`Precio → $${fp.precios.precio_venta}`);
      if (fp.precios?.precio_compra !== undefined) fp.cambios.push(`Costo → $${fp.precios.precio_compra}`);
      if (fp.ubicacion) fp.cambios.push(`Ubicación → ${fp.ubicacion}`);
      if (!fp.cambios.length) {
        fp.accion = 'sin_cambios';
        if (fp.existencia === null) fp.avisos.push('No trae existencia: no se toca.');
      }
    }
    if (fp.accion === 'actualizar') resumen.actualizar++;
    else resumen.sinCambios++;
  }
  resumen.piezasNuevas = redondear(resumen.piezasNuevas);
  if (!filas.length) {
    return { filas, columnas: col, ignoradas, resumen, error: 'El archivo no trae productos debajo de los encabezados.' };
  }
  return { filas, columnas: col, ignoradas, resumen };
}

/** Encabezados de la plantilla (en este orden). */
export const ENCABEZADOS_PLANTILLA = ['Código', 'Nombre', 'Categoría', 'Precio de venta', 'Costo', 'Existencia en sistema', 'Contado', 'Mínimo', 'Marca', 'Presentación', 'Ubicación', 'Caducidad'];

/** Filas para la plantilla con el catálogo actual (para contar y llenar «Contado»). */
export function filasPlantillaConCatalogo(productos: Producto[]): Array<Array<string | number>> {
  return productos
    .filter((p) => p.activo !== false && !p.soloDemo)
    .sort((a, b) => normalizarNombre(a.nombre).localeCompare(normalizarNombre(b.nombre)))
    .map((p) => [
      p.codigo_barras || p.pdvCodigo || '',
      p.nombre || '',
      p.categoria || '',
      Number(p.precio_venta) || 0,
      Number(p.precio_compra) || 0,
      Number(p.stock_actual) || 0,
      '',
      Number(p.stock_minimo) || 0,
      p.marca || '',
      p.presentacion || '',
      p.ubicacion_almacen || '',
      p.fecha_caducidad || '',
    ]);
}

/** Ejemplo para la plantilla vacía. */
export const FILAS_EJEMPLO_PLANTILLA: Array<Array<string | number>> = [
  ['7501234567890', 'Croqueta adulto raza mediana 2 kg', 'Alimento', 289, 190, '', 12, 3, 'Marca', 'Bolsa 2 kg', 'Anaquel A', ''],
  ['', 'Shampoo avena 500 ml', 'Peluquería', 145, 80, '', 6, 2, '', 'Frasco 500 ml', 'Estética', '31/12/2027'],
];

/** CSV del plan con errores, para corregir en Excel y volver a subir. */
export function filasErroresParaCsv(plan: PlanImport): Array<{ fila: number; nombre: string; codigo: string; problema: string }> {
  return plan.filas.filter((f) => f.accion === 'error').map((f) => ({ fila: f.fila, nombre: f.nombre, codigo: f.codigo, problema: f.errores.join(' ') }));
}
