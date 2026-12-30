import { CajaMovimiento, CajaPeriodoModo } from '../caja.models';

/** Spec 160 — cuentas de la pantalla de Finanzas. Solo lee los movimientos de caja. */

export interface LineaHistorial {
  nombre: string;
  cantidad: number;
  precio: number;
}

export type MovimientoAnalitico = CajaMovimiento & { lineas?: LineaHistorial[] };

export type ServicioId = 'banio' | 'pension' | 'clinica' | 'domicilio' | 'producto' | 'otro';

export const SERVICIO_LABELS: Record<ServicioId, string> = {
  banio: 'Baños y peluquería',
  pension: 'Pensión',
  clinica: 'Consultas, vacunas y cirugías',
  domicilio: 'Domicilios',
  producto: 'Productos',
  otro: 'Otros',
};

export interface Barra {
  clave: string;
  etiqueta: string;
  total: number;
  /** 0–100 respecto a la barra más grande. */
  pct: number;
}

export interface BarraDia extends Barra {
  fecha: string;
  gastos: number;
  pctGastos: number;
}

export interface Analiticas {
  entro: number;
  gastos: number;
  quedo: number;
  cobros: number;
  promedio: number;
  /** null = no hay con qué comparar. */
  anterior: { etiqueta: string; entro: number; gastos: number; quedo: number; cambioEntro: number } | null;
  costo: { vendido: number; costo: number; dejo: number; margenPct: number; sinCosto: number };
  banios: number;
  pensiones: number;
  diasPension: number;
  dias: BarraDia[];
  mejorDia: BarraDia | null;
  semana: Barra[];
  servicios: Barra[];
  metodos: Barra[];
  gastosPor: Barra[];
  meses: Array<Barra & { gastos: number; quedo: number; actual: boolean }>;
  top: Array<Barra & { veces: number }>;
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const METODOS: Record<string, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

const num = (v: unknown) => Number(v) || 0;
const pesos = (v: number) => Math.round(v * 100) / 100;

const fechaLocal = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sumarDias = (iso: string, n: number) => {
  const d = fechaLocal(iso);
  d.setDate(d.getDate() + n);
  return isoLocal(d);
};

/** Días de un rango, contando las dos puntas. */
const diasEntre = (desde: string, hasta: string) =>
  Math.round((fechaLocal(hasta).getTime() - fechaLocal(desde).getTime()) / 86400000) + 1;

/** Con más días que esto, las barras por día no se leen: se ve mes con mes. */
export const MAX_DIAS_EN_GRAFICA = 62;

/** Clasifica un renglón de Eleventa por su nombre (el historial no guarda la mascota). */
export function servicioDeLinea(nombre: string): ServicioId {
  const n = String(nombre || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/n\u0303/g, 'n');
  if (/shampoo|jabon|toallit/.test(n)) return 'producto';
  if (/pension|hospedaje|guarderia/.test(n)) return 'pension';
  if (/\bbano|corte (de unas|higienico)|estetica/.test(n)) return 'banio';
  if (/domicilio|^dom\b/.test(n)) return 'domicilio';
  if (
    /consulta|vacuna|desparasitacion|castracion|\bosh\b|cirug|\bcx\b|curacion|hospitaliz|biometria|quimica|ultrasonido|radiografia|snap|aplicacion|eutanasia|cremacion|examen|hisopado|piometra|cistotomia|dehiscencia|deshiscencia|carta de buena|limpieza/.test(
      n
    )
  ) {
    return 'clinica';
  }
  return 'producto';
}

/** Un baño es un renglón de baño; uñas, higiénico y garrapaticida son extras de otro baño. */
const esBanioContable = (nombre: string) =>
  servicioDeLinea(nombre) === 'banio' && !/u[nñ]as|higi[eé]nico|garrapaticida/i.test(nombre);

const CATEGORIA_SERVICIO: Record<string, ServicioId> = {
  banio: 'banio',
  corte: 'banio',
  pension: 'pension',
  consulta: 'clinica',
  vacuna: 'clinica',
  cirugia: 'clinica',
  domicilio: 'domicilio',
  venta_producto: 'producto',
};

/** Reparte el monto de un cobro entre servicios, en proporción a sus renglones. */
function repartir(m: MovimientoAnalitico): Array<[ServicioId, number]> {
  const lineas = m.lineas || [];
  const suma = lineas.reduce((a, l) => a + num(l.cantidad) * num(l.precio), 0);
  if (suma <= 0) return [[CATEGORIA_SERVICIO[m.categoria || ''] || 'otro', num(m.monto)]];
  return lineas.map((l) => [servicioDeLinea(l.nombre), (num(m.monto) * num(l.cantidad) * num(l.precio)) / suma]);
}

function barras(mapa: Map<string, number>, etiqueta: (k: string) => string, ordenar = true): Barra[] {
  const max = Math.max(1, ...mapa.values());
  const filas = [...mapa].map(([clave, total]) => ({
    clave,
    etiqueta: etiqueta(clave),
    total: pesos(total),
    pct: Math.max(0, (total / max) * 100),
  }));
  return ordenar ? filas.sort((a, b) => b.total - a.total) : filas;
}

const acumular = (mapa: Map<string, number>, clave: string, monto: number) =>
  mapa.set(clave, (mapa.get(clave) || 0) + monto);

function totales(filas: MovimientoAnalitico[]) {
  let entro = 0;
  let gastos = 0;
  for (const m of filas) {
    if (m.tipo === 'ingreso') entro += num(m.monto);
    else if (m.tipo === 'egreso') gastos += num(m.monto);
  }
  return { entro: pesos(entro), gastos: pesos(gastos), quedo: pesos(entro - gastos) };
}

/**
 * Periodo anterior comparable. Si el actual va a medias, se compara contra los mismos días del anterior.
 */
export function rangoAnterior(
  modo: CajaPeriodoModo,
  rango: { desde: string; hasta: string },
  hoy: string
): { desde: string; hasta: string; etiqueta: string } {
  const enCurso = hoy >= rango.desde && hoy < rango.hasta;
  if (modo === 'anio') {
    const y = Number(rango.desde.slice(0, 4)) - 1;
    const corte = enCurso ? hoy.slice(4) : '-12-31';
    return {
      desde: `${y}-01-01`,
      hasta: `${y}${corte}`,
      etiqueta: enCurso ? `las mismas fechas de ${y}` : `${y}`,
    };
  }
  if (modo === 'rango') {
    const largo = diasEntre(rango.desde, rango.hasta);
    return {
      desde: sumarDias(rango.desde, -largo),
      hasta: sumarDias(rango.desde, -1),
      etiqueta: `los ${largo} días anteriores`,
    };
  }
  if (modo === 'dia') {
    const d = sumarDias(rango.desde, -7);
    return { desde: d, hasta: d, etiqueta: 'el mismo día de la semana pasada' };
  }
  if (modo === 'semana') {
    const desde = sumarDias(rango.desde, -7);
    const hasta = sumarDias(enCurso ? hoy : rango.hasta, -7);
    return { desde, hasta, etiqueta: enCurso ? 'los mismos días de la semana pasada' : 'la semana anterior' };
  }
  const ini = fechaLocal(rango.desde);
  const prev = new Date(ini.getFullYear(), ini.getMonth() - 1, 1);
  const ultimo = new Date(ini.getFullYear(), ini.getMonth(), 0).getDate();
  const dia = enCurso ? Math.min(Number(hoy.slice(8, 10)), ultimo) : ultimo;
  const mes = MESES[prev.getMonth()];
  return {
    desde: isoLocal(prev),
    hasta: isoLocal(new Date(prev.getFullYear(), prev.getMonth(), dia)),
    etiqueta: enCurso ? `del 1 al ${dia} de ${mes}` : mes,
  };
}

export function calcularAnaliticas(
  todos: MovimientoAnalitico[],
  modo: CajaPeriodoModo,
  rango: { desde: string; hasta: string },
  hoy: string
): Analiticas {
  const activos = (todos || []).filter((m) => m && m.activo !== false && m.fecha);
  const entre = (desde: string, hasta: string) => activos.filter((m) => m.fecha >= desde && m.fecha <= hasta);
  const filas = entre(rango.desde, rango.hasta);
  const ingresos = filas.filter((m) => m.tipo === 'ingreso');
  const t = totales(filas);

  const ant = rangoAnterior(modo, rango, hoy);
  const filasAnt = entre(ant.desde, ant.hasta);
  const tAnt = totales(filasAnt);
  // Si el historial empieza a media comparación (p. ej. el 19 de septiembre), no se compara.
  const primera = activos.reduce((min, m) => (m.fecha < min ? m.fecha : min), '9999');
  const anterior =
    tAnt.entro > 0 && primera <= ant.desde
      ? { etiqueta: ant.etiqueta, ...tAnt, cambioEntro: Math.round(((t.entro - tAnt.entro) / tAnt.entro) * 100) }
      : null;

  let vendido = 0;
  let costo = 0;
  let banios = 0;
  let pensiones = 0;
  let diasPension = 0;
  const porDia = new Map<string, number>();
  const gastoDia = new Map<string, number>();
  const porServicio = new Map<string, number>();
  const porMetodo = new Map<string, number>();
  const porGasto = new Map<string, number>();
  const porProducto = new Map<string, number>();
  const veces = new Map<string, number>();
  const porSemana = new Map<string, number>(DIAS_SEMANA.map((_, i) => [String(i), 0]));

  for (const m of filas) {
    if (m.tipo === 'egreso') {
      acumular(gastoDia, m.fecha, num(m.monto));
      acumular(porGasto, m.categoria || 'otro', num(m.monto));
    }
  }
  for (const m of ingresos) {
    const monto = num(m.monto);
    acumular(porDia, m.fecha, monto);
    acumular(porSemana, String((fechaLocal(m.fecha).getDay() + 6) % 7), monto);
    acumular(porMetodo, m.metodoPago, monto);
    for (const [servicio, parte] of repartir(m)) acumular(porServicio, servicio, parte);
    // Costo 0 = no se capturó (Eleventa guarda ganancia = total cuando el producto no tiene costo).
    if (num(m.costoAsociado) > 0) {
      vendido += monto;
      costo += num(m.costoAsociado);
    }
    if (m.lineas?.length) {
      for (const l of m.lineas) {
        if (esBanioContable(l.nombre)) banios++;
        if (servicioDeLinea(l.nombre) === 'pension') {
          pensiones++;
          diasPension += num(l.cantidad);
        }
        const nombre = String(l.nombre || '').replace(/^\d+-/, '');
        if (nombre) {
          acumular(porProducto, nombre, num(l.cantidad) * num(l.precio));
          acumular(veces, nombre, 1);
        }
      }
    } else if (m.categoria === 'banio' || m.categoria === 'corte') banios++;
    else if (m.categoria === 'pension') pensiones++;
  }

  const fechas: string[] = [];
  const fin = rango.hasta < hoy || rango.desde > hoy ? rango.hasta : hoy;
  for (let f = rango.desde; f <= fin; f = sumarDias(f, 1)) fechas.push(f);
  const maxDia = Math.max(1, ...porDia.values(), ...gastoDia.values());
  const dias: BarraDia[] = fechas.map((fecha) => {
    const total = porDia.get(fecha) || 0;
    const gastos = gastoDia.get(fecha) || 0;
    const d = fechaLocal(fecha);
    return {
      clave: fecha,
      fecha,
      etiqueta: `${DIAS_SEMANA[(d.getDay() + 6) % 7]} ${d.getDate()}`,
      total: pesos(total),
      gastos: pesos(gastos),
      pct: (total / maxDia) * 100,
      pctGastos: (gastos / maxDia) * 100,
    };
  });
  const mejorDia = dias.reduce<BarraDia | null>((mejor, d) => (d.total > (mejor?.total || 0) ? d : mejor), null);

  // En año o rango, los meses de ese periodo; si no, seis meses hasta el que se está viendo.
  // Los meses vacíos del principio no se muestran.
  const largo = modo === 'anio' || modo === 'rango';
  const base = fechaLocal(largo ? fin : rango.desde);
  const inicio = fechaLocal(rango.desde);
  const atras = largo ? (base.getFullYear() - inicio.getFullYear()) * 12 + base.getMonth() - inicio.getMonth() : 5;
  const meses: Analiticas['meses'] = [];
  for (let i = atras; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const clave = isoLocal(d).slice(0, 7);
    const delMes = activos.filter((m) => m.fecha.startsWith(clave));
    const tm = totales(largo ? delMes.filter((m) => m.fecha >= rango.desde && m.fecha <= rango.hasta) : delMes);
    if (!meses.length && !tm.entro && !tm.gastos) continue;
    meses.push({
      clave,
      etiqueta: MESES[d.getMonth()].slice(0, 3) + (atras > 11 ? ` ${clave.slice(2, 4)}` : ''),
      total: tm.entro,
      gastos: tm.gastos,
      quedo: tm.quedo,
      actual: largo || clave === rango.desde.slice(0, 7),
      pct: 0,
    });
  }
  const maxMes = Math.max(1, ...meses.map((m) => m.total));
  meses.forEach((m) => (m.pct = (m.total / maxMes) * 100));

  return {
    ...t,
    cobros: ingresos.length,
    promedio: ingresos.length ? pesos(t.entro / ingresos.length) : 0,
    anterior,
    costo: {
      vendido: pesos(vendido),
      costo: pesos(costo),
      dejo: pesos(vendido - costo),
      margenPct: vendido ? Math.round(((vendido - costo) / vendido) * 100) : 0,
      sinCosto: pesos(t.entro - vendido),
    },
    banios,
    pensiones,
    diasPension: pesos(diasPension),
    dias,
    mejorDia,
    semana: barras(porSemana, (k) => DIAS_SEMANA[Number(k)], false).sort((a, b) => Number(a.clave) - Number(b.clave)),
    servicios: barras(porServicio, (k) => SERVICIO_LABELS[k as ServicioId]),
    metodos: barras(porMetodo, (k) => METODOS[k] || k),
    gastosPor: barras(porGasto, (k) => k),
    meses,
    top: barras(porProducto, (k) => k)
      .slice(0, 8)
      .map((b) => ({ ...b, veces: veces.get(b.clave) || 0 })),
  };
}
