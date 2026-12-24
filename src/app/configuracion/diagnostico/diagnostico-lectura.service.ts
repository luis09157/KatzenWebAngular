import { Injectable } from '@angular/core';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { ErrorDiagnostico, RUTA_DIAGNOSTICO, UsoDia, diaLocal } from '../../core/diagnostico/diagnostico.util';

export interface DatosDiagnostico {
  dias: string[];
  errores: ErrorDiagnostico[];
  uso: Record<string, UsoDia>;
}

/** Spec 134 — lee lo registrado en Diagnóstico para la pantalla de Configuración → Diagnóstico. */
@Injectable({ providedIn: 'root' })
export class DiagnosticoLecturaService {
  constructor(private readonly db: AngularFireDatabase) {}

  /** Días aaaa-mm-dd desde hoy hacia atrás. */
  static ultimosDias(n: number, hoy = new Date()): string[] {
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - i);
      return diaLocal(d);
    });
  }

  async leer(nDias: number): Promise<DatosDiagnostico> {
    const dias = DiagnosticoLecturaService.ultimosDias(nDias);
    const [errores, uso] = await Promise.all([
      Promise.all(dias.map((d) => this.db.database.ref(`${RUTA_DIAGNOSTICO}/Errores/${d}`).once('value'))),
      Promise.all(dias.map((d) => this.db.database.ref(`${RUTA_DIAGNOSTICO}/Uso/${d}`).once('value'))),
    ]);
    const lista: ErrorDiagnostico[] = [];
    for (const snap of errores) {
      const val = (snap.val() || {}) as Record<string, ErrorDiagnostico>;
      for (const e of Object.values(val)) if (e && typeof e === 'object') lista.push({ ...e, pasos: Array.isArray(e.pasos) ? e.pasos : [] });
    }
    const porDia: Record<string, UsoDia> = {};
    uso.forEach((snap, i) => {
      const v = snap.val();
      if (v) porDia[dias[i]] = v as UsoDia;
    });
    return { dias, errores: lista, uso: porDia };
  }

  /** Borra los errores de días anteriores a `dias` atrás. Devuelve cuántos días se borraron. */
  async borrarErroresViejos(dias = 30): Promise<number> {
    const limite = DiagnosticoLecturaService.ultimosDias(dias)[dias - 1];
    const snap = await this.db.database.ref(`${RUTA_DIAGNOSTICO}/Errores`).once('value');
    const viejos = Object.keys(snap.val() || {}).filter((d) => d < limite);
    for (const d of viejos) await this.db.database.ref(`${RUTA_DIAGNOSTICO}/Errores/${d}`).set(null);
    return viejos.length;
  }
}
