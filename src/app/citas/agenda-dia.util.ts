/**
 * Spec 138 — agenda del día en columnas: una por veterinario (o «Sin asignar»), citas en orden de hora.
 * Solo acomoda las filas que ya trae el listado.
 */
export interface FilaAgendaDia {
  fecha_cita_iso?: string;
  hora?: string;
  fecha_hora?: string;
  veterinario?: string;
  estado?: string;
  [k: string]: unknown;
}

export interface ColumnaAgendaDia<T> {
  veterinario: string;
  filas: T[];
}

export function horaDeCita(c: FilaAgendaDia): string {
  const h = String(c?.hora || '').trim();
  if (/^\d{1,2}:\d{2}/.test(h)) return h.padStart(5, '0').slice(0, 5);
  const m = String(c?.fecha_hora || '').match(/T?(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
}

export function agendaDelDia<T extends FilaAgendaDia>(filas: T[], hoyIso: string): ColumnaAgendaDia<T>[] {
  const porVet = new Map<string, T[]>();
  for (const c of filas || []) {
    if (String(c?.fecha_cita_iso || '').slice(0, 10) !== hoyIso) continue;
    if (String(c?.estado || '').toLowerCase() === 'cancelada') continue;
    const vet = String(c?.veterinario || '').trim() || 'Sin asignar';
    if (!porVet.has(vet)) porVet.set(vet, []);
    porVet.get(vet)!.push(c);
  }
  const cols = [...porVet.entries()].map(([veterinario, f]) => ({
    veterinario,
    filas: f.sort((a, b) => horaDeCita(a).localeCompare(horaDeCita(b))),
  }));
  return cols.sort((a, b) =>
    a.veterinario === 'Sin asignar' ? 1 : b.veterinario === 'Sin asignar' ? -1 : a.veterinario.localeCompare(b.veterinario, 'es'),
  );
}
