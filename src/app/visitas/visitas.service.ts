import { normalizeFechaIso } from '../core/utils/periodo-filtro.util';
import { Injectable } from '@angular/core';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { Observable, firstValueFrom } from 'rxjs';
import { map, take } from 'rxjs/operators';
import { omitUndefinedRtdb } from '../core/utils/omit-undefined-rtdb.util';
import { stampRtdbIdAfterPush } from '../core/utils/rtdb-push.util';
import { CurrentStaffService } from '../core/services/current-staff.service';
import { ClientesService } from '../clientes/clientes.service';
import { CajaService } from '../finanzas/caja.service';
import { CajaMetodoPago, CajaMovimientoFormData } from '../finanzas/caja.models';
import { InventarioService } from '../inventario/inventario.service';
import {
  lineaDescontoInventario,
  lineasADevolver,
  montoDevolucion,
  reintegrosInventario,
  salidasDeLinea,
} from './pos-devolucion.util';
import { Producto } from '../shared/inventario.models';
import { sanitizeVisitaLineaForRtdb, sanitizeVisitaLineasForRtdb } from './visita-linea-rtdb.util';
import { Visita, VisitaFormData, VisitaLinea, VisitaLineaCategoria, VISITA_LINEA_A_CAJA } from './visitas.models';
import { domicilioDeOrigen, domicilioYaEnLineas, lineaDomicilio } from '../domicilios/domicilio-linea.util';
import { agregarSaldoCliente, hoyLocalIsoDate, nuevaLineaId, recalcularVisita, roundMoney } from './visitas.util';
import { esClienteMostrador } from './visita-mostrador.util';
import {
  folioTicketDesdeNumero,
  maxFolioDelDia,
  siguienteContadorFolio,
  ymdDesdeFechaIso,
} from './folio-ticket-visita.util';
import {
  agregarLineaAlTicket,
  apartarTicketDelDia,
  armarCobroAtomico,
  armarDevolucionAtomica,
  errorTicketGuardado,
  RUTA_FOLIOS_TICKET,
  RUTA_TICKET_DEL_DIA,
} from './ticket-atomico.util';

@Injectable({ providedIn: 'root' })
export class VisitasService {
  private readonly path = 'Katzen/Visitas';

  constructor(
    private db: AngularFireDatabase,
    private currentStaff: CurrentStaffService,
    private clientesService: ClientesService,
    private cajaService: CajaService,
    private inventario: InventarioService
  ) {}

  getVisitas(): Observable<Visita[]> {
    return this.db
      .list<Visita>(this.path)
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes
            .map((c) => this.normalize(c.payload.key!, c.payload.val() as Visita))
            .filter((v) => v.activo !== false)
            .sort(
              (a, b) =>
                String(b.fecha || '').localeCompare(String(a.fecha || '')) ||
                String(b.created_at || '').localeCompare(String(a.created_at || ''))
            )
        )
      );
  }

  getVisitasPorCliente(clienteId: string): Observable<Visita[]> {
    return this.db
      .list<Visita>(this.path, (ref) => ref.orderByChild('cliente_id').equalTo(clienteId))
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes
            .map((c) => this.normalize(c.payload.key!, c.payload.val() as Visita))
            .filter((v) => v.activo !== false)
            .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
        )
      );
  }

  async getVisita(id: string): Promise<Visita | null> {
    const val = await firstValueFrom(this.db.object<Visita>(`${this.path}/${id}`).valueChanges().pipe(take(1)));
    if (!val) return null;
    return this.normalize(id, val);
  }

  /** `idFijo` (spec 124): crea el ticket con una clave ya apartada (ticket del día). */
  async crearVisita(data: VisitaFormData, idFijo?: string): Promise<string> {
    const staffId = await this.currentStaff.getStaffId();
    const now = new Date().toISOString();
    const lineas = sanitizeVisitaLineasForRtdb(Array.isArray(data.lineas) ? data.lineas : []);
    const calc = recalcularVisita({ lineas, pagado: 0 });
    const payload: Visita = {
      cliente_id: data.cliente_id,
      cliente: data.cliente || '',
      paciente_id: data.paciente_id || undefined,
      paciente: data.paciente || '',
      fecha: normalizeFechaIso(data.fecha) || hoyLocalIsoDate(),
      estado: calc.estado,
      lineas,
      total: calc.total,
      pagado: 0,
      saldo: calc.saldo,
      cajaMovimientoIds: [],
      notas: data.notas || '',
      atendidoPorUid: data.atendidoPorUid || undefined,
      atendidoPorNombre: data.atendidoPorNombre || undefined,
      esMostrador: data.esMostrador === true || esClienteMostrador(data.cliente_id) || undefined,
      activo: true,
      created_at: now,
      updated_at: now,
      created_by: staffId || 'system',
    };
    let key: string;
    if (idFijo) {
      await this.db
        .object(`${this.path}/${idFijo}`)
        .set({ ...omitUndefinedRtdb(payload as unknown as Record<string, unknown>), id: idFijo });
      key = idFijo;
    } else {
      const ref = await this.db
        .list<Visita>(this.path)
        .push(omitUndefinedRtdb(payload as unknown as Record<string, unknown>) as unknown as Visita);
      key = ref.key!;
    }
    // Spec 123: desde aquí el ticket YA existe; un fallo posterior no debe deshacer el inventario.
    try {
      if (!idFijo) await stampRtdbIdAfterPush(this.db, this.path, key);
      await this.vincularOrigenesDesdeLineas(key, lineas);
      await this.syncSaldoCliente(data.cliente_id);
    } catch (e) {
      throw errorTicketGuardado(e);
    }
    return key;
  }

  async actualizarVisita(id: string, patch: Partial<Visita>): Promise<void> {
    const current = await this.getVisita(id);
    if (!current) throw new Error('Visita no encontrada');

    const mergedLineas = sanitizeVisitaLineasForRtdb(patch.lineas != null ? patch.lineas : current.lineas);
    const mergedPagado = patch.pagado != null ? patch.pagado : current.pagado;
    const calc = recalcularVisita({
      lineas: mergedLineas,
      pagado: mergedPagado,
      estado: patch.estado ?? current.estado,
    });

    const nuevoEstado = patch.estado === 'cancelada' ? 'cancelada' : calc.estado;
    await this.db.object(`${this.path}/${id}`).update(
      omitUndefinedRtdb({
        ...patch,
        ...(patch.fecha != null ? { fecha: normalizeFechaIso(patch.fecha) || patch.fecha } : {}),
        lineas: mergedLineas,
        total: calc.total,
        pagado: calc.pagado,
        saldo: calc.saldo,
        estado: nuevoEstado,
        updated_at: new Date().toISOString(),
      } as Record<string, unknown>)
    );

    // Spec 123: el ticket ya se guardó; un fallo posterior no debe deshacer el inventario.
    try {
      if (patch.lineas != null) {
        await this.vincularOrigenesDesdeLineas(id, mergedLineas);
      }

      if (nuevoEstado === 'cerrada') {
        await this.propagarCobroServiciosOrigen({
          ...current,
          ...patch,
          id,
          lineas: mergedLineas,
          estado: nuevoEstado,
          pagado: calc.pagado,
          saldo: calc.saldo,
          total: calc.total,
        });
      }

      await this.syncSaldoCliente(patch.cliente_id != null ? String(patch.cliente_id) : current.cliente_id);
      if (patch.cliente_id != null && patch.cliente_id !== current.cliente_id) {
        await this.syncSaldoCliente(current.cliente_id);
      }
    } catch (e) {
      throw errorTicketGuardado(e);
    }
  }

  async setLineas(id: string, lineas: VisitaLinea[]): Promise<void> {
    await this.actualizarVisita(id, { lineas });
  }

  /**
   * Spec 123: se agrega sobre el ticket TAL COMO ESTÁ en el servidor (transacción). Antes se leía,
   * se agregaba y se reescribía la lista completa: si otra persona agregaba algo al mismo tiempo,
   * una de las dos líneas se perdía (servicio sin cobrar).
   */
  async agregarLinea(id: string, linea: Omit<VisitaLinea, 'id'> & { id?: string }): Promise<void> {
    const next = sanitizeVisitaLineaForRtdb({
      id: linea.id || nuevaLineaId(),
      descripcion: String(linea.descripcion || '').trim(),
      monto: roundMoney(linea.monto),
      categoria: linea.categoria,
      citaId: linea.citaId,
      banioId: linea.banioId,
      vacunaId: linea.vacunaId,
      productoId: linea.productoId,
      cantidad: linea.cantidad,
      pensionId: linea.pensionId,
      historialId: linea.historialId,
      movimientoInventarioId: linea.movimientoInventarioId,
      servicioClinicaId: linea.servicioClinicaId,
      costo: linea.costo,
      precio_venta: linea.precio_venta,
      iva: linea.iva,
      ganancia: linea.ganancia,
      aplicaIva: linea.aplicaIva,
      tasaIva: linea.tasaIva,
      domicilio: linea.domicilio,
      domicilioDe: linea.domicilioDe,
    });
    const res = await this.db.database
      .ref(`${this.path}/${id}`)
      .transaction((raw) => agregarLineaAlTicket(raw, next, new Date().toISOString()));
    if (!res.committed || !res.snapshot.exists()) throw new Error('Visita no encontrada');
    const guardada = this.normalize(id, res.snapshot.val() as Visita);
    await this.vincularOrigenesDesdeLineas(id, [next]);
    if (guardada.estado === 'cerrada') await this.propagarCobroServiciosOrigen(guardada);
    await this.syncSaldoCliente(guardada.cliente_id);
  }

  /** Visita abierta/parcial del cliente en la fecha (sin crear). Spec 036. */
  async buscarVisitaAbiertaDelDia(clienteId: string, fecha?: string): Promise<Visita | null> {
    if (!clienteId) return null;
    // Spec 127: algunas pantallas mandan «22/12/2026»; sin normalizar no encontraba el ticket abierto.
    const fechaIso = normalizeFechaIso(fecha) || hoyLocalIsoDate();
    const lista = await firstValueFrom(this.getVisitasPorCliente(clienteId).pipe(take(1)));
    return (
      (lista || []).find(
        (v) => v.fecha === fechaIso && (v.estado === 'abierta' || v.estado === 'parcial') && v.activo !== false
      ) || null
    );
  }

  /**
   * Busca visita abierta/parcial del cliente en la fecha; si no existe, crea una.
   */
  async obtenerOCrearVisitaDelDia(opts: {
    cliente_id: string;
    cliente?: string;
    paciente_id?: string;
    paciente?: string;
    fecha?: string;
  }): Promise<Visita> {
    const fecha = normalizeFechaIso(opts.fecha) || hoyLocalIsoDate();
    const existing = await this.buscarVisitaAbiertaDelDia(opts.cliente_id, fecha);
    if (existing?.id) return existing;

    // Spec 124: aparta el ticket del día antes de crearlo. Dos «mandar a cobrar» al mismo tiempo
    // (p. ej. peluquería y consultorio) creaban dos tickets abiertos para el mismo cliente.
    const abierta = (v: Visita | null): v is Visita =>
      !!v && v.activo !== false && (v.estado === 'abierta' || v.estado === 'parcial');
    const apartado = this.db.database.ref(`${RUTA_TICKET_DEL_DIA}/${fecha}/${opts.cliente_id}`);
    const previo = ((await apartado.once('value')).val() as string | null) || null;
    if (previo) {
      const v = await this.getVisita(previo);
      if (abierta(v)) return v;
    }
    const nuevoId = this.db.createPushId();
    const tx = await apartado.transaction((actual) => apartarTicketDelDia(actual, previo, nuevoId));
    const ganador = String(tx.snapshot.val() || '');
    if (ganador && ganador !== nuevoId) {
      // Otra persona lo apartó primero: se usa su ticket (puede tardar un instante en existir).
      for (let intento = 0; intento < 3; intento++) {
        const v = await this.getVisita(ganador);
        if (abierta(v)) return v;
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    const id = await this.crearVisita(
      {
        cliente_id: opts.cliente_id,
        cliente: opts.cliente,
        paciente_id: opts.paciente_id,
        paciente: opts.paciente,
        fecha,
      },
      ganador === nuevoId ? nuevoId : undefined
    );
    const created = await this.getVisita(id);
    if (!created) throw new Error('No se pudo crear la visita');
    return created;
  }

  /**
   * Agrega línea desde cita/baño y marca visitaId en origen vía callback.
   */
  async agregarServicioAVisita(opts: {
    cliente_id: string;
    cliente?: string;
    paciente_id?: string;
    paciente?: string;
    descripcion: string;
    monto: number;
    categoria: VisitaLineaCategoria;
    citaId?: string;
    banioId?: string;
    pensionId?: string;
    vacunaId?: string;
    historialId?: string;
    productoId?: string;
    movimientoInventarioId?: string;
    fecha?: string;
  }): Promise<{ visitaId: string; lineaId: string }> {
    const visita = await this.obtenerOCrearVisitaDelDia(opts);
    const lineaId = nuevaLineaId();
    await this.agregarLinea(visita.id!, {
      id: lineaId,
      descripcion: opts.descripcion,
      monto: opts.monto,
      categoria: opts.categoria,
      citaId: opts.citaId,
      banioId: opts.banioId,
      pensionId: opts.pensionId,
      vacunaId: opts.vacunaId,
      historialId: opts.historialId,
      productoId: opts.productoId,
      movimientoInventarioId: opts.movimientoInventarioId,
    });
    if (opts.paciente_id && !visita.paciente_id) {
      await this.db.object(`${this.path}/${visita.id}`).update({
        paciente_id: opts.paciente_id,
        paciente: opts.paciente || visita.paciente || '',
        updated_at: new Date().toISOString(),
      });
    }
    await this.marcarVisitaIdEnOrigen(visita.id!, opts);
    await this.agregarDomicilioDeOrigen(visita.id!, opts);
    return { visitaId: visita.id!, lineaId };
  }

  /**
   * Spec 107 — si el baño o la cita es a domicilio, agrega su línea «Domicilio»
   * (una sola vez). Si falla, no rompe el alta del servicio.
   */
  private async agregarDomicilioDeOrigen(
    visitaId: string,
    opts: { banioId?: string; citaId?: string; paciente?: string }
  ): Promise<void> {
    const origen = opts.banioId
      ? { tipo: 'banio' as const, id: opts.banioId, path: `Katzen/Banios/${opts.banioId}/domicilio` }
      : opts.citaId
        ? { tipo: 'cita' as const, id: opts.citaId, path: `Katzen/Citas/${opts.citaId}/domicilio` }
        : null;
    if (!origen) return;
    try {
      const snap = await this.db.database.ref(origen.path).once('value');
      const dom = domicilioDeOrigen(snap.val());
      if (!dom) return;
      const visita = await this.getVisita(visitaId);
      if (!visita || domicilioYaEnLineas(visita.lineas, origen)) return;
      await this.agregarLinea(visitaId, lineaDomicilio(nuevaLineaId(), dom, { paciente: opts.paciente, origen }));
    } catch {
      /* el servicio ya quedó en el ticket; el domicilio se puede agregar a mano */
    }
  }

  /** Spec 045 — marca visitaId en baños/citas/etc. referenciados en líneas. */
  async vincularOrigenesDesdeLineas(visitaId: string, lineas: VisitaLinea[] | null | undefined): Promise<void> {
    for (const linea of lineas || []) {
      await this.marcarVisitaIdEnOrigen(visitaId, {
        banioId: linea.banioId,
        citaId: linea.citaId,
        pensionId: linea.pensionId,
        vacunaId: linea.vacunaId,
        historialId: linea.historialId,
        movimientoInventarioId: linea.movimientoInventarioId,
      });
    }
  }

  /** Spec 040 — vincula entidad origen al ticket (evita doble línea). */
  private async marcarVisitaIdEnOrigen(
    visitaId: string,
    opts: {
      citaId?: string;
      banioId?: string;
      pensionId?: string;
      vacunaId?: string;
      historialId?: string;
      movimientoInventarioId?: string;
    }
  ): Promise<void> {
    const now = new Date().toISOString();
    const patch = { visitaId, updated_at: now };
    if (opts.banioId) {
      await this.db.object(`Katzen/Banios/${opts.banioId}`).update(patch);
    }
    if (opts.citaId) {
      await this.db.object(`Katzen/Citas/${opts.citaId}`).update(patch);
    }
    if (opts.pensionId) {
      await this.db.object(`Katzen/Pension/Estancias/${opts.pensionId}`).update(patch);
    }
    if (opts.vacunaId) {
      await this.db.object(`Katzen/Vacunas/${opts.vacunaId}`).update(patch);
    }
    if (opts.historialId) {
      await this.db.object(`Katzen/Historiales_Clinicos/${opts.historialId}`).update(patch);
    }
    if (opts.movimientoInventarioId) {
      await this.db
        .object(`Katzen/Inventario/Movimientos/${opts.movimientoInventarioId}`)
        .update({ visitaId, updated_at: now });
    }
  }

  async registrarPago(
    visitaId: string,
    opts: {
      monto: number;
      metodoPago: CajaMetodoPago;
      ivaDeclarado?: boolean;
      notas?: string;
      categoria?: VisitaLineaCategoria;
    }
  ): Promise<string> {
    const visita = await this.getVisita(visitaId);
    if (!visita) throw new Error('Visita no encontrada');
    if (visita.estado === 'cancelada' || visita.estado === 'cerrada') {
      throw new Error('La visita no admite más cobros');
    }
    const monto = roundMoney(opts.monto);
    if (monto <= 0) throw new Error('El monto debe ser mayor a 0');
    if (monto > roundMoney(visita.saldo) + 0.001) {
      throw new Error('El monto no puede superar el saldo pendiente');
    }

    const categoria = opts.categoria || (visita.lineas?.length === 1 ? visita.lineas[0].categoria : 'otro');

    const form: CajaMovimientoFormData = {
      tipo: 'ingreso',
      monto,
      metodoPago: opts.metodoPago,
      ivaDeclarado: !!opts.ivaDeclarado,
      concepto: `Visita ${visita.fecha} — ${visita.cliente || visita.cliente_id}`.slice(0, 120),
      // Día en que entra el dinero, no el del ticket (2026-10-26).
      fecha: hoyLocalIsoDate(),
      clienteId: visita.cliente_id,
      visitaId,
      notas: opts.notas,
      categoria: VISITA_LINEA_A_CAJA[categoria] || 'otro',
    };

    const { movIds } = await this.registrarCobro(visitaId, [form]);
    try {
      await this.asignarFolioSiFalta(visitaId);
    } catch (e) {
      console.error('Cobro registrado; no se pudo asignar el folio:', e);
    }
    return movIds[movIds.length - 1];
  }

  /**
   * Spec 123 — cobro «todo o nada»: los ingresos de caja y el ticket (pagado, saldo, estado)
   * se guardan en UNA sola escritura. Antes eran pasos sueltos y un fallo a la mitad dejaba el
   * dinero en caja con el ticket «por cobrar» (se podía cobrar dos veces).
   * Lo que sigue al cobro (turno, servicios cobrados, saldo del cliente) nunca hace fallar el cobro.
   */
  async registrarCobro(
    visitaId: string,
    movimientos: CajaMovimientoFormData[]
  ): Promise<{ movIds: string[]; pagado: number }> {
    const visita = await this.getVisita(visitaId);
    if (!visita) throw new Error('Visita no encontrada');
    const armados = [];
    for (const m of movimientos.filter((x) => (Number(x.monto) || 0) > 0)) {
      armados.push(await this.cajaService.armarMovimiento({ ...m, visitaId }));
    }
    const r = armarCobroAtomico(visitaId, visita, armados, new Date().toISOString());
    await this.db.database.ref().update(r.updates);

    for (const a of armados) {
      try {
        await this.cajaService.asegurarTurnoDelDia(a.row.fecha);
      } catch (e) {
        console.error('Turno de caja no se pudo abrir (el cobro sí quedó):', e);
      }
    }
    try {
      if (r.estado === 'cerrada') {
        const v = await this.getVisita(visitaId);
        if (v) await this.propagarCobroServiciosOrigen(v);
      }
      await this.syncSaldoCliente(visita.cliente_id);
    } catch (e) {
      console.error('Cobro registrado; falló un paso posterior:', e);
    }
    return { movIds: r.movIds, pagado: r.pagado };
  }

  /** Spec 071 — folio KV-YYYYMMDD-NNN al primer cobro. */
  async asignarFolioSiFalta(visitaId: string): Promise<string> {
    const visita = await this.getVisita(visitaId);
    if (!visita) throw new Error('Visita no encontrada');
    const ya = String(visita.folio || '').trim();
    if (ya) return ya;
    const fecha = visita.fecha || hoyLocalIsoDate();
    const ymd = ymdDesdeFechaIso(fecha);
    if (!ymd) return '';
    // Spec 124: contador del día en transacción (antes se bajaban TODOS los tickets y dos cobros
    // simultáneos podían sacar el mismo folio). La semilla son los folios que ya existían ese día.
    const delDia = await this.db.database.ref(this.path).orderByChild('fecha').equalTo(fecha).once('value');
    const folios = Object.values((delDia.val() || {}) as Record<string, { folio?: string }>).map((v) => v?.folio);
    const semilla = maxFolioDelDia(ymd, folios);
    const tx = await this.db.database
      .ref(`${RUTA_FOLIOS_TICKET}/${ymd}`)
      .transaction((actual) => siguienteContadorFolio(actual, semilla));
    const n = Number(tx.snapshot.val());
    if (!tx.committed || !Number.isFinite(n) || n <= 0) throw new Error('No se pudo asignar el folio');
    const propuesto = folioTicketDesdeNumero(ymd, n);
    // Solo si el ticket aún no tiene folio (otro cobro pudo ponérselo mientras tanto).
    const asignado = await this.db.database
      .ref(`${this.path}/${visitaId}/folio`)
      .transaction((actual) => (String(actual || '').trim() ? undefined : propuesto));
    return String(asignado.snapshot.val() || propuesto).trim();
  }

  /**
   * Spec 064 — devolución: egreso de caja + marca de línea + reintegro de stock.
   * Spec 123 y 127: el egreso, la marca y las existencias van en UNA escritura; si falla, no queda nada
   * a medias y se puede reintentar. Solo se avisa si un producto ya no existe en el inventario.
   */
  async devolverLineas(visitaId: string, lineaIds: string[], metodoPago: CajaMetodoPago = 'efectivo'): Promise<void> {
    const visita = await this.getVisita(visitaId);
    if (!visita) throw new Error('Visita no encontrada');
    if (visita.estado === 'cancelada') {
      throw new Error('La visita cancelada no admite devoluciones');
    }
    const sel = lineasADevolver(visita.lineas || [], lineaIds);
    if (!sel.length) {
      throw new Error('No hay líneas para devolver');
    }
    const productos = await this.productosARegresar(sel);
    const monto = montoDevolucion(sel);
    const egreso = await this.cajaService.armarMovimiento({
      tipo: 'egreso',
      monto,
      metodoPago,
      ivaDeclarado: false,
      concepto: `Devolución ticket ${visita.fecha} — ${visita.cliente || visita.cliente_id}`.slice(0, 120),
      // Día en que sale el dinero (2026-10-26).
      fecha: hoyLocalIsoDate(),
      clienteId: visita.cliente_id,
      visitaId,
      categoria: 'otro',
      notas: `Líneas: ${sel.map((l) => l.descripcion).join(', ')}`,
    });
    const r = armarDevolucionAtomica(
      visitaId,
      visita,
      sel.map((l) => l.id),
      egreso,
      new Date().toISOString()
    );
    // Spec 127: caja, ticket y existencias en una sola escritura (antes el inventario iba aparte).
    const noEncontrados = await this.inventario.regresarAlInventario(
      productos,
      { motivo: 'Devolución de venta', observaciones: `Visita ${visitaId}`, visitaId },
      r.updates
    );
    try {
      if (r.estado === 'cerrada') {
        const v = await this.getVisita(visitaId);
        if (v) await this.propagarCobroServiciosOrigen(v);
      }
      await this.syncSaldoCliente(visita.cliente_id);
    } catch (e) {
      console.error('Devolución registrada; falló un paso posterior:', e);
    }
    if (noEncontrados.length) {
      throw new Error(
        `La devolución quedó registrada en caja, pero no se pudo regresar al inventario: ${this.nombresDeProductos(sel, noEncontrados)}. Ajústalo a mano en Inventario.`
      );
    }
  }

  /**
   * Borrar un ticket sin cobros. Spec 127: regresa sus productos al inventario una sola vez
   * (antes se cancelaba y las existencias quedaban descontadas para siempre).
   */
  async bajaLogicaVisita(id: string): Promise<void> {
    // Solo quien logra cancelarla regresa el inventario (doble clic, dos computadoras).
    let conCobros = false;
    const tx = await this.db.database.ref(`${this.path}/${id}`).transaction((raw) => {
      conCobros = false;
      if (!raw) return raw;
      if ((Number(raw.pagado) || 0) > 0.009) {
        conCobros = true;
        return undefined;
      }
      if (raw.activo === false || raw.estado === 'cancelada') return undefined;
      return { ...raw, activo: false, estado: 'cancelada', saldo: 0, updated_at: new Date().toISOString() };
    });
    if (conCobros) throw new Error('Este ticket ya tiene cobros. Usa Devolver en cada línea antes de borrarlo.');
    if (!tx.committed || !tx.snapshot.exists()) return;

    const cancelada = this.normalize(id, tx.snapshot.val() as Visita);
    let noEncontrados: string[] = [];
    try {
      const productos = cancelada.inventarioRegresadoEn ? [] : await this.productosARegresar(cancelada.lineas);
      if (productos.length) {
        noEncontrados = await this.inventario.regresarAlInventario(
          productos,
          { motivo: 'Ticket borrado', observaciones: `Visita ${id}`, visitaId: id },
          { [`${this.path}/${id}/inventarioRegresadoEn`]: new Date().toISOString() }
        );
      }
    } catch (error) {
      // No se regresó nada (escritura única): el ticket vuelve a quedar abierto para reintentar.
      const abierta = recalcularVisita({ lineas: cancelada.lineas, pagado: cancelada.pagado });
      await this.db.object(`${this.path}/${id}`).update({
        activo: true,
        estado: abierta.estado,
        saldo: abierta.saldo,
        updated_at: new Date().toISOString(),
      });
      throw error;
    }
    await this.syncSaldoCliente(cancelada.cliente_id);
    if (noEncontrados.length) {
      throw new Error(
        `El ticket se borró, pero no se pudo regresar al inventario: ${this.nombresDeProductos(cancelada.lineas, noEncontrados)}. Ajústalo a mano en Inventario.`
      );
    }
  }

  /** Spec 127 — lo que estas líneas descontaron del inventario, sumado por producto (kits = componentes). */
  private async productosARegresar(lineas: VisitaLinea[]): Promise<{ productoId: string; cantidad: number }[]> {
    const salidas: { productoId: string; cantidad: number }[] = [];
    let catalogo: Producto[] | undefined;
    for (const linea of (lineas || []).filter(lineaDescontoInventario)) {
      const mov = (
        await this.db.database.ref(`Katzen/Inventario/Movimientos/${linea.movimientoInventarioId}`).once('value')
      ).val() as { producto_id?: string; cantidad?: number } | null;
      const esKitAnterior =
        !linea.salidasInventario?.length &&
        !!mov?.producto_id &&
        !!linea.productoId &&
        mov.producto_id !== linea.productoId;
      if (esKitAnterior && !catalogo) {
        const val = (await this.db.database.ref('Katzen/Inventario/Productos').once('value')).val() || {};
        catalogo = Object.entries(val as Record<string, Producto>).map(([id, p]) => ({ ...p, id }));
      }
      salidas.push(...salidasDeLinea(linea, mov, catalogo));
    }
    return reintegrosInventario(salidas);
  }

  private nombresDeProductos(lineas: VisitaLinea[], ids: string[]): string {
    return ids.map((id) => lineas.find((l) => l.productoId === id)?.descripcion || id).join(', ');
  }

  async syncSaldoCliente(clienteId: string): Promise<number> {
    if (!clienteId || esClienteMostrador(clienteId)) return 0;
    const visitas = await firstValueFrom(this.getVisitasPorCliente(clienteId).pipe(take(1)));
    const saldo = agregarSaldoCliente(visitas || []);
    await this.clientesService.actualizarCliente(clienteId, { saldoPendiente: saldo });
    return saldo;
  }

  /**
   * Spec 039: al cerrar ticket, marca baños/citas/pensión origen como cobrados
   * (sin duplicar movimiento de caja en el servicio).
   */
  private async propagarCobroServiciosOrigen(visita: Visita): Promise<void> {
    if (!visita?.id || visita.estado !== 'cerrada') return;
    const now = new Date().toISOString();
    const lineas = visita.lineas || [];

    for (const linea of lineas) {
      if (linea.banioId) {
        await this.db.object(`Katzen/Banios/${linea.banioId}`).update({
          pagado: true,
          updated_at: now,
        });
      }
      if (linea.citaId) {
        await this.db.object(`Katzen/Citas/${linea.citaId}`).update({
          cobrada: true,
          cobradaEnVisitaId: visita.id,
          updated_at: now,
        });
      }
      if (linea.pensionId) {
        await this.db.object(`Katzen/Pension/Estancias/${linea.pensionId}`).update({
          cobradaEnVisitaId: visita.id,
          updated_at: now,
        });
      }
      if (linea.vacunaId) {
        await this.db.object(`Katzen/Vacunas/${linea.vacunaId}`).update({
          cobradaEnVisitaId: visita.id,
          updated_at: now,
        });
      }
      if (linea.historialId) {
        await this.db.object(`Katzen/Historiales_Clinicos/${linea.historialId}`).update({
          cobradaEnVisitaId: visita.id,
          cobrada: true,
          updated_at: now,
        });
      }
      if (linea.movimientoInventarioId) {
        const cajaIds = visita.cajaMovimientoIds || [];
        const cajaId = cajaIds.length ? cajaIds[cajaIds.length - 1] : undefined;
        const patch: Record<string, string> = { updated_at: now };
        if (cajaId) patch['cajaMovimientoId'] = cajaId;
        await this.db.object(`Katzen/Inventario/Movimientos/${linea.movimientoInventarioId}`).update(patch);
      }
    }
  }

  private normalize(id: string, raw: Visita): Visita {
    const lineas = Array.isArray(raw?.lineas) ? raw.lineas : [];
    const calc = recalcularVisita({
      lineas,
      pagado: Number(raw?.pagado) || 0,
      estado: raw?.estado,
    });
    return {
      ...raw,
      id,
      // Siempre ISO aunque se haya guardado dd/mm/aaaa (2026-10-26).
      fecha: normalizeFechaIso(raw?.fecha) || raw?.fecha,
      lineas,
      total: calc.total,
      pagado: calc.pagado,
      saldo: calc.saldo,
      estado: raw?.estado === 'cancelada' ? 'cancelada' : calc.estado,
      cajaMovimientoIds: Array.isArray(raw?.cajaMovimientoIds) ? raw.cajaMovimientoIds : [],
      activo: raw?.activo !== false,
    };
  }
}
