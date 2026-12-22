import { parseFechaFlexible } from '../../vacunas/vacuna-recordatorio.util';
import { normalizeFechaIso } from './periodo-filtro.util';

/**
 * Fecha guardada → `Date` para un formulario de EDITAR (spec 127).
 *
 * En la base conviven `YYYY-MM-DD`, `YYYY-MM-DD HH:mm:ss` (hora local), ISO con zona (`…Z`) y
 * `dd/mm/aaaa`. El datepicker nativo no lee la segunda (deja el control inválido) y corre un día la
 * primera; `split('-')` no lee ISO con zona ni `dd/mm/aaaa`. `null` si no se reconoce: el llamador
 * debe conservar lo guardado, nunca escribir una fecha inventada.
 */
export function fechaParaFormulario(valor: unknown): Date | null {
  if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;
  const s = String(valor ?? '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const conZona = new Date(s);
    return isNaN(conZona.getTime()) ? null : conZona;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return parseFechaFlexible(s);
  return parseFechaFlexible(normalizeFechaIso(s));
}

/** ¿El formulario conserva la fecha que cargó? (mismo minuto: los formularios no capturan segundos). */
export function mismaFechaMinuto(a: Date | null | undefined, b: Date | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return Math.floor(a.getTime() / 60000) === Math.floor(b.getTime() / 60000);
}
