/**
 * Persistencia de ticket POS + salidas inventario/kits (spec 080).
 * Casi puro: I/O vía deps. Sin cambiar negocio (mostrador, BOM, stock, demo).
 */
import { ErrorDeDato } from '../core/avisos/avisos.util';
import { Producto } from '../shared/inventario.models';
import { productoDescuentaInventarioPos } from '../core/utils/producto-search.util';
import { esIdProductoDemoPos, esProductoDemoPos, lineasSinProductosDemo } from './pos-catalogo-demo.util';
import { MENSAJE_KIT_SIN_BOM, productoEsKit, resolverVentaKit } from './pos-kit-bom.util';
import { CLIENTE_MOSTRADOR_ID, CLIENTE_MOSTRADOR_NOMBRE, esClienteMostrador } from './visita-mostrador.util';
import { Visita, VisitaFormData, VisitaLinea, VISITA_ESTADO_LABELS } from './visitas.models';
import { hoyLocalIsoDate } from './visitas.util';
import { fueTicketGuardado } from './ticket-atomico.util';

export interface PersistirFormRaw {
  cliente_id?: string | null;
  cliente?: string | null;
  paciente_id?: string | null;
  paciente?: string | null;
  fecha?: string | null;
  notas?: string | null;
  atendidoPorUid?: string | null;
  atendidoPorNombre?: string | null;
}

export interface PersistirVisitaContexto {
  /**
   * Spec 123 — ids de las líneas tal como se cargaron del servidor. Las que aparezcan en el
   * servidor y no estén aquí ni en pantalla las agregó otra persona: se conservan al guardar.
   */
  lineasCargadasIds?: string[];
  soloLectura: boolean;
  modoMostrador: boolean;
  visitaId: string | null | undefined;
  lineas: VisitaLinea[];
  productosCatalogo: Producto[];
  form: PersistirFormRaw;
  pagado: number;
}

/** Resumen mínimo del ticket abierto del día (confirmación Swal). */
export interface TicketAbiertoResumen {
  id?: string;
  cliente?: string;
  fecha: string;
  saldo: number;
  pagado?: number;
  estado: string;
  lineas?: VisitaLinea[];
}

export type RegistrarSalidaFn = (
  productoId: string,
  cantidad: number,
  motivo: string,
  pacienteId: string,
  historialId: string,
  ventaId: string,
  observaciones: string,
  visitaId: string
) => Promise<string>;

export interface PersistirVisitaDeps {
  buscarVisitaAbiertaDelDia: (clienteId: string, fecha: string) => Promise<TicketAbiertoResumen | null>;
  confirmarUsarTicketExistente: (existente: TicketAbiertoResumen, clienteNombre: string) => Promise<boolean>;
  actualizarVisita: (id: string, patch: Partial<Visita> & { lineas: VisitaLinea[] }) => Promise<void>;
  crearVisita: (data: VisitaFormData) => Promise<string>;
  vincularOrigenesDesdeLineas: (visitaId: string, lineas: VisitaLinea[]) => Promise<void>;
  registrarSalida: RegistrarSalidaFn;
  /** Spec 123 — regresa al inventario una salida hecha en un intento que no se pudo guardar. */
  revertirSalida?: RevertirSalidaFn;
  /** Spec 123 — líneas actuales del ticket en el servidor (para no pisar las que agregó otra persona). */
  getLineasActuales?: (visitaId: string) => Promise<VisitaLinea[]>;
}

export type RevertirSalidaFn = (
  productoId: string,
  cantidad: number,
  nota: string,
  movimientoId: string
) => Promise<unknown>;

/** Salida de inventario hecha durante un intento de guardado. */
export interface SalidaHecha {
  productoId: string;
  cantidad: number;
  descripcion: string;
  movimientoId: string;
}

/**
 * Spec 123 — si el ticket no se pudo guardar, regresa lo que se descontó en ese intento
 * (si no, al reintentar se descontaba dos veces). Devuelve lo que no se pudo regresar.
 */
export async function revertirSalidas(hechas: SalidaHecha[], revertir: RevertirSalidaFn): Promise<string[]> {
  const fallas: string[] = [];
  for (const h of [...hechas].reverse()) {
    try {
      await revertir(h.productoId, h.cantidad, `Reverso: el ticket no se guardó (${h.descripcion})`, h.movimientoId);
    } catch {
      fallas.push(`${h.descripcion} × ${h.cantidad}`);
    }
  }
  return fallas;
}

export interface PersistirVisitaResultado {
  visitaId: string;
  lineas: VisitaLinea[];
  esEdicion: true;
  pagado: number;
  estadoLabel?: string;
  adoptadoTicketExistente: boolean;
}

export interface ClientePersistirResuelto {
  esMostrador: boolean;
  clienteId: string;
  clienteNombre: string;
}

/** Resuelve cliente mostrador vs dueño real (mismas reglas que el diálogo). */
export function resolverClientePersistir(
  modoMostrador: boolean,
  clienteIdRaw: string | null | undefined,
  clienteNombreRaw: string | null | undefined
): ClientePersistirResuelto {
  const esMostrador = modoMostrador || esClienteMostrador(clienteIdRaw);
  return {
    esMostrador,
    clienteId: esMostrador ? CLIENTE_MOSTRADOR_ID : String(clienteIdRaw || '').trim(),
    clienteNombre: esMostrador ? CLIENTE_MOSTRADOR_NOMBRE : String(clienteNombreRaw || '').trim(),
  };
}

/**
 * Registra salidas de inventario para líneas `venta_producto` sin movimiento.
 * Kits: N salidas de componentes vía `resolverVentaKit` (no inventa BOM).
 * Demo POS: se omiten.
 */
export async function asegurarSalidasProducto(
  lineas: VisitaLinea[],
  pacienteId: string,
  opts: { productosCatalogo: Producto[]; visitaId: string; hechas?: SalidaHecha[] },
  deps: { registrarSalida: RegistrarSalidaFn }
): Promise<VisitaLinea[]> {
  const out: VisitaLinea[] = [];
  for (const linea of lineas) {
    if (linea.categoria === 'venta_producto' && linea.productoId && !linea.movimientoInventarioId) {
      if (
        esIdProductoDemoPos(linea.productoId) ||
        esProductoDemoPos(opts.productosCatalogo.find((p) => p.id === linea.productoId))
      ) {
        continue;
      }
      const qty = Math.max(1, Number(linea.cantidad) || 1);
      const prod = opts.productosCatalogo.find((p) => p.id === linea.productoId);
      if (!productoDescuentaInventarioPos(prod)) {
        out.push({ ...linea, cantidad: qty });
        continue;
      }
      if (productoEsKit(prod)) {
        const kit = resolverVentaKit(prod!, qty, opts.productosCatalogo, {});
        if (!kit.ok) {
          throw new ErrorDeDato(kit.mensaje || MENSAJE_KIT_SIN_BOM);
        }
        let firstId = '';
        const salidas: NonNullable<VisitaLinea['salidasInventario']> = [];
        for (const s of kit.salidas) {
          const movId = await deps.registrarSalida(
            s.productoId,
            s.cantidad,
            'venta_directa',
            pacienteId || '',
            '',
            '',
            `Ticket visita · kit ${prod!.nombre} · ${s.nombre} × ${s.cantidad}`,
            opts.visitaId || ''
          );
          opts.hechas?.push({
            productoId: s.productoId,
            cantidad: s.cantidad,
            descripcion: `${prod!.nombre} · ${s.nombre}`,
            movimientoId: movId,
          });
          salidas.push({ productoId: s.productoId, cantidad: s.cantidad, movimientoId: movId });
          if (!firstId) firstId = movId;
        }
        out.push({
          ...linea,
          cantidad: qty,
          movimientoInventarioId: firstId,
          salidasInventario: salidas,
        });
      } else {
        const movId = await deps.registrarSalida(
          linea.productoId,
          qty,
          'venta_directa',
          pacienteId || '',
          '',
          '',
          `Ticket visita · ${linea.descripcion}`,
          opts.visitaId || ''
        );
        opts.hechas?.push({
          productoId: linea.productoId,
          cantidad: qty,
          descripcion: linea.descripcion,
          movimientoId: movId,
        });
        out.push({ ...linea, cantidad: qty, movimientoInventarioId: movId });
      }
    } else {
      out.push(linea);
    }
  }
  return out;
}

function patchVisitaDesdeForm(
  cliente: ClientePersistirResuelto,
  form: PersistirFormRaw,
  lineas: VisitaLinea[]
): VisitaFormData & { lineas: VisitaLinea[] } {
  return {
    cliente_id: cliente.clienteId,
    cliente: cliente.clienteNombre,
    paciente_id: cliente.esMostrador ? undefined : form.paciente_id || undefined,
    paciente: cliente.esMostrador ? '' : form.paciente || '',
    fecha: String(form.fecha || ''),
    notas: form.notas || '',
    atendidoPorUid: form.atendidoPorUid || undefined,
    atendidoPorNombre: form.atendidoPorNombre || undefined,
    esMostrador: cliente.esMostrador || undefined,
    lineas,
  };
}

/**
 * Orden canónico de persistir ticket:
 * 1) validar lectura / cliente / fecha
 * 2) opcional: adoptar ticket abierto del día (no mostrador)
 * 3) filtrar demo → salidas inventario/kits
 * 4) actualizar o crear visita (+ vincular orígenes si hay movimientos)
 */
export async function ejecutarPersistirVisita(
  ctx: PersistirVisitaContexto,
  deps: PersistirVisitaDeps
): Promise<PersistirVisitaResultado> {
  if (ctx.soloLectura) {
    throw new ErrorDeDato('El ticket está cerrado o cancelado.');
  }
  const cliente = resolverClientePersistir(ctx.modoMostrador, ctx.form.cliente_id, ctx.form.cliente);
  if (!cliente.esMostrador && !cliente.clienteId) {
    throw new ErrorDeDato('Elige el dueño, o activa venta de mostrador para vender sin cliente.');
  }
  if (!String(ctx.form.fecha || '').trim()) {
    throw new ErrorDeDato('La fecha es obligatoria.');
  }

  let visitaId = ctx.visitaId || '';
  let lineas = [...ctx.lineas];
  let pagado = ctx.pagado;
  let estadoLabel: string | undefined;
  let adoptadoTicketExistente = false;

  if (!visitaId && !cliente.esMostrador) {
    const existente = await deps.buscarVisitaAbiertaDelDia(cliente.clienteId, ctx.form.fecha || hoyLocalIsoDate());
    if (existente?.id) {
      const usar = await deps.confirmarUsarTicketExistente(existente, cliente.clienteNombre);
      if (usar) {
        visitaId = existente.id;
        adoptadoTicketExistente = true;
        lineas = [...(existente.lineas || []), ...lineas];
        pagado = Number(existente.pagado) || 0;
        estadoLabel = VISITA_ESTADO_LABELS[existente.estado as keyof typeof VISITA_ESTADO_LABELS] || existente.estado;
      }
    }
  }

  // Spec 123: no borrar lo que otra persona agregó al ticket mientras estaba abierto en pantalla.
  if (visitaId && !adoptadoTicketExistente && ctx.lineasCargadasIds && deps.getLineasActuales) {
    const enPantalla = new Set(lineas.map((l) => l.id));
    const cargadas = new Set(ctx.lineasCargadasIds);
    const deOtros = (await deps.getLineasActuales(visitaId)).filter(
      (l) => l?.id && !enPantalla.has(l.id) && !cargadas.has(l.id)
    );
    if (deOtros.length) lineas = [...lineas, ...deOtros];
  }

  const persistibles = lineasSinProductosDemo(lineas, ctx.productosCatalogo);
  if (!persistibles.length) {
    throw new ErrorDeDato('El catálogo de muestra no se cobra ni se guarda. Agrega productos reales del inventario.');
  }
  const hechas: SalidaHecha[] = [];
  let id = visitaId;
  try {
    lineas = await asegurarSalidasProducto(
      persistibles,
      String(ctx.form.paciente_id || ''),
      { productosCatalogo: ctx.productosCatalogo, visitaId, hechas },
      { registrarSalida: deps.registrarSalida }
    );
    const patch = patchVisitaDesdeForm(cliente, ctx.form, lineas);
    if (visitaId) {
      await deps.actualizarVisita(visitaId, patch);
    } else {
      id = await deps.crearVisita(patch);
    }
  } catch (error) {
    // Spec 123: si el ticket no se guardó, regresa al inventario lo descontado en este intento.
    // Si el ticket SÍ quedó (falló un paso posterior), lo descontado ya está en él: no se regresa.
    if (!hechas.length || !deps.revertirSalida || fueTicketGuardado(error)) throw error;
    const fallas = await revertirSalidas(hechas, deps.revertirSalida);
    if (!fallas.length) throw error;
    const base = error instanceof Error ? error.message : 'No se pudo guardar el ticket';
    throw new ErrorDeDato(
      `${base}. Además no se pudo regresar al inventario: ${fallas.join(', ')}. Ajústalo a mano en Inventario.`,
      true
    );
  }

  if (visitaId) {
    // actualizarVisita ya vincula si hay lineas; reforzamos para baños/citas sin stock
    await deps.vincularOrigenesDesdeLineas(visitaId, lineas);
    return {
      visitaId,
      lineas,
      esEdicion: true,
      pagado,
      estadoLabel,
      adoptadoTicketExistente,
    };
  }

  // crearVisita también vincula; llamada explícita cubre baño/cita aunque no haya movimiento inventario
  await deps.vincularOrigenesDesdeLineas(id, lineas);
  return {
    visitaId: id,
    lineas,
    esEdicion: true,
    pagado,
    estadoLabel,
    adoptadoTicketExistente: false,
  };
}
