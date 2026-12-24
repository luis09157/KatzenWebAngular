/**
 * Spec 144 — Pensión del día (misma idea que Peluquería, spec 143).
 * Quién está hospedado, quién sale hoy (avisar → entregar y cobrar), quién entra hoy o mañana,
 * quién ya salió y falta cobrar. Solo ordena filas que ya trae el listado: no lee ni escribe en la base.
 */

export interface FilaPension {
  id?: string;
  estado?: string;
  fecha_ingreso?: string;
  fecha_salida_prevista?: string;
  fecha_salida_real?: string;
  precio_dia?: number;
  precio_total?: number;
  cajaMovimientoId?: string;
  visitaId?: string;
  cobradaEnVisitaId?: string;
  /** Spec 144 — aditivo: cuándo se avisó al dueño que hoy sale (ms). */
  avisado_at?: number;
}

export interface VistaPension<T> {
  hospedados: T[];
  salenHoy: T[];
  entran: T[];
  proximas: T[];
  porCobrar: T[];
  kpis: {
    hospedados: number;
    salenHoy: number;
    sinAvisar: number;
    entranHoy: number;
    entranManana: number;
    porCobrar: number;
  };
}

function dia(v: unknown): string {
  return String(v || '').slice(0, 10);
}

export function sumarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Noches entre dos fechas ISO (mínimo 1). */
export function noches(desde: string, hasta?: string): number {
  if (!desde || !hasta) return 1;
  const a = new Date(`${dia(desde)}T12:00:00`).getTime();
  const b = new Date(`${dia(hasta)}T12:00:00`).getTime();
  return Math.max(1, Math.round((b - a) / 86400000));
}

export function yaCobrada(f: FilaPension): boolean {
  return !!(f?.cajaMovimientoId || f?.visitaId || f?.cobradaEnVisitaId);
}

/** «Noche 2 de 4» y avance para la barra. La noche actual queda entre 1 y el total. */
export function nocheDe(f: FilaPension, hoyIso: string): { actual: number; total: number; avance: number } {
  const ingreso = dia(f.fecha_ingreso);
  const total = noches(ingreso, dia(f.fecha_salida_prevista) || undefined);
  const llevadas = ingreso && ingreso < hoyIso ? noches(ingreso, hoyIso) : 0;
  return {
    actual: Math.min(total, Math.max(1, llevadas + 1)),
    total,
    avance: Math.min(100, Math.round((llevadas / total) * 100)),
  };
}

/** Lo que se cobra al entregar hoy: noches reales × precio por día; si no hay precio por día, el total. */
export function montoAlEntregar(f: FilaPension, hoyIso: string): number {
  const porDia = Number(f.precio_dia) || 0;
  if (porDia > 0) return Math.round(porDia * noches(dia(f.fecha_ingreso), hoyIso) * 100) / 100;
  return Number(f.precio_total) || 0;
}

export function vistaPension<T extends FilaPension>(filas: T[], hoyIso: string): VistaPension<T> {
  const manana = sumarDias(hoyIso, 1);
  const hospedados: T[] = [];
  const salenHoy: T[] = [];
  const entran: T[] = [];
  const proximas: T[] = [];
  const porCobrar: T[] = [];

  for (const f of filas || []) {
    const estado = String(f?.estado || '');
    if (estado === 'activa') {
      const sale = dia(f.fecha_salida_prevista);
      if (sale && sale <= hoyIso) salenHoy.push(f);
      else hospedados.push(f);
    } else if (estado === 'reservada') {
      if (dia(f.fecha_ingreso) <= manana) entran.push(f);
      else proximas.push(f);
    } else if (estado === 'finalizada' && !yaCobrada(f)) {
      porCobrar.push(f);
    }
  }

  const porSalida = (a: T, b: T) => dia(a.fecha_salida_prevista).localeCompare(dia(b.fecha_salida_prevista));
  const porIngreso = (a: T, b: T) => dia(a.fecha_ingreso).localeCompare(dia(b.fecha_ingreso));
  hospedados.sort(porSalida);
  salenHoy.sort((a, b) => Number(!!a.avisado_at) - Number(!!b.avisado_at) || porSalida(a, b));
  entran.sort(porIngreso);
  proximas.sort(porIngreso);
  porCobrar.sort((a, b) => dia(b.fecha_salida_real).localeCompare(dia(a.fecha_salida_real)));

  return {
    hospedados,
    salenHoy,
    entran,
    proximas: proximas.slice(0, 5),
    porCobrar,
    kpis: {
      hospedados: hospedados.length + salenHoy.length,
      salenHoy: salenHoy.length,
      sinAvisar: salenHoy.filter((f) => !f.avisado_at).length,
      entranHoy: entran.filter((f) => dia(f.fecha_ingreso) <= hoyIso).length,
      entranManana: entran.filter((f) => dia(f.fecha_ingreso) === manana).length,
      porCobrar: porCobrar.reduce((s, f) => s + (Number(f.precio_total) || 0), 0),
    },
  };
}

/** Mensaje de WhatsApp «hoy sale». */
export function mensajeSalidaWhatsapp(nombreDueno: string, nombreMascota: string): string {
  const saludo = nombreDueno ? `Hola ${nombreDueno.split(/\s+/)[0]}` : 'Hola';
  const mascota = nombreMascota || 'tu mascota';
  return `${saludo}, ${mascota} ya puede regresar a casa hoy 🐾. Te esperamos en KATZEN, Blvd. Acapulco 611. ¡Gracias por confiar en nosotros!`;
}

/** «Sale hoy», «Debía salir ayer», «Debía salir hace 3 días». */
export function textoSalida(f: FilaPension, hoyIso: string): string {
  const sale = dia(f.fecha_salida_prevista);
  if (!sale || sale === hoyIso) return 'Sale hoy';
  const atraso = noches(sale, hoyIso);
  return atraso === 1 ? 'Debía salir ayer' : `Debía salir hace ${atraso} días`;
}

/** «Llega hoy», «Llega mañana», «Debía llegar ayer». */
export function textoLlegada(f: FilaPension, hoyIso: string): string {
  const llega = dia(f.fecha_ingreso);
  if (llega === hoyIso) return 'Llega hoy';
  if (llega === sumarDias(hoyIso, 1)) return 'Llega mañana';
  if (llega < hoyIso) {
    const atraso = noches(llega, hoyIso);
    return atraso === 1 ? 'Debía llegar ayer' : `Debía llegar hace ${atraso} días`;
  }
  return `Llega ${llega}`;
}
