import { of } from 'rxjs';

type Nodo = Record<string, any>;

/** Igual que RTDB: rechaza `undefined` en cualquier profundidad. */
function validar(valor: unknown, ruta: string): void {
  if (valor === undefined) throw new Error(`value argument contains undefined in property '${ruta}'`);
  if (valor && typeof valor === 'object' && !(valor instanceof Date)) {
    for (const [k, v] of Object.entries(valor)) validar(v, `${ruta}.${k}`);
  }
}

/** RTDB no guarda `null`, `Date` ni objetos o listas vacíos. */
function limpiar(valor: any): any {
  if (valor === null || valor instanceof Date) return null;
  if (typeof valor !== 'object') return valor;
  const entradas = Object.entries(valor)
    .map(([k, v]) => [k, limpiar(v)] as const)
    .filter(([, v]) => v !== null);
  if (!entradas.length) return null;
  return Array.isArray(valor) ? entradas.map(([, v]) => v) : Object.fromEntries(entradas);
}

/**
 * Base RTDB en memoria para pruebas (spec 127). No conecta a Firebase.
 * Reproduce lo que hacía fallar a la app: rechaza `undefined`, `update` fusiona y es todo o nada,
 * `null` borra y `ServerValue.increment` suma.
 */
export class RtdbMemoria {
  datos: Nodo;
  /** Si se define, la escritura cuya ruta coincide falla (simula un corte a la mitad). */
  fallarAlEscribir: RegExp | null = null;
  private consecutivo = 0;

  constructor(inicial: Nodo) {
    this.datos = JSON.parse(JSON.stringify(inicial));
  }

  leer(ruta: string): any {
    const v = this.partes(ruta).reduce((n: any, k) => (n == null ? null : n[k]), this.datos);
    return v == null ? null : limpiar(JSON.parse(JSON.stringify(v)));
  }

  private partes(ruta: string): string[] {
    return ruta.split('/').filter(Boolean);
  }

  private escribir(cambios: [string, unknown][]): void {
    for (const [ruta, valor] of cambios) {
      validar(valor, ruta);
      if (this.fallarAlEscribir?.test(ruta)) throw new Error(`Falla simulada al escribir ${ruta}`);
    }
    for (const [ruta, valor] of cambios) {
      const claves = this.partes(ruta);
      const ultima = claves.pop()!;
      const padre = claves.reduce((n: any, k) => (n[k] ??= {}), this.datos);
      const suma = (valor as any)?.['.sv']?.increment;
      const nuevo = suma != null ? (Number(padre[ultima]) || 0) + suma : limpiar(valor);
      if (nuevo === null) delete padre[ultima];
      else padre[ultima] = JSON.parse(JSON.stringify(nuevo));
    }
  }

  private foto(valor: any, key: string | null = null) {
    return { key, val: () => valor, exists: () => valor != null };
  }

  private referencia(ruta: string, filtro?: { campo: string; valor?: unknown; desde?: string; hasta?: string }): any {
    const leer = () => {
      const val = this.leer(ruta);
      if (!filtro || !val) return val;
      const { campo, valor, desde, hasta } = filtro;
      if (valor === undefined && desde === undefined && hasta === undefined) return val;
      const filas = Object.entries(val).filter(([, r]: any) => {
        const x = r?.[campo];
        if (valor !== undefined) return x === valor;
        return typeof x === 'string' && (desde === undefined || x >= desde) && (hasta === undefined || x <= hasta);
      });
      return filas.length ? Object.fromEntries(filas) : null;
    };
    return {
      leer,
      orderByChild: (campo: string) => this.referencia(ruta, { campo }),
      equalTo: (valor: unknown) => this.referencia(ruta, { campo: filtro?.campo || '', valor }),
      startAt: (desde: string) => this.referencia(ruta, { ...filtro, campo: filtro?.campo || '', desde }),
      endAt: (hasta: string) => this.referencia(ruta, { ...filtro, campo: filtro?.campo || '', hasta }),
      once: async () => this.foto(leer()),
      set: async (v: unknown) => this.escribir([[ruta, v]]),
      update: async (v: Nodo) => this.escribir(Object.entries(v).map(([k, x]) => [`${ruta}/${k}`, x])),
      transaction: async (fn: (actual: any) => any) => {
        // Firebase llama primero con la copia local (puede no existir); si eso devuelve undefined, aborta.
        const r = fn(null) === undefined ? undefined : fn(this.leer(ruta));
        if (r !== undefined) this.escribir([[ruta, r]]);
        return { committed: r !== undefined, snapshot: this.foto(this.leer(ruta)) };
      },
    };
  }

  /** Para `{ provide: AngularFireDatabase, useValue: memoria.angularFire() }`. */
  angularFire(): any {
    const createPushId = () => `nuevo-${++this.consecutivo}`;
    return {
      createPushId,
      database: { ref: (ruta = '') => this.referencia(ruta) },
      object: (ruta: string) => ({
        ...this.referencia(ruta),
        valueChanges: () => of(this.leer(ruta)),
        snapshotChanges: () => of({ payload: this.foto(this.leer(ruta), this.partes(ruta).pop() || null) }),
      }),
      list: (ruta: string, consulta?: (ref: any) => any) => {
        const ref = consulta ? consulta(this.referencia(ruta)) : this.referencia(ruta);
        const filas = () => Object.entries((ref.leer() || {}) as Nodo);
        return {
          valueChanges: () => of(filas().map(([, v]) => v)),
          snapshotChanges: () => of(filas().map(([k, v]) => ({ key: k, payload: this.foto(v, k) }))),
          push: async (v: unknown) => {
            const key = createPushId();
            this.escribir([[`${ruta}/${key}`, v]]);
            return { key };
          },
        };
      },
    };
  }
}
