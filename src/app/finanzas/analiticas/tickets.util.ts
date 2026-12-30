import { Visita } from '../../visitas/visitas.models';
import { MovimientoAnalitico, servicioDeLinea } from './analiticas.util';

/** Spec 160 — historial de tickets cobrados: los de la web y los que se trajeron de Eleventa. Solo lectura. */

export interface RenglonTicket {
  texto: string;
  monto: number;
}

export interface TicketHistorial {
  clave: string;
  fecha: string;
  /** ISO del primer cobro, para la hora. */
  momento: string;
  folio: string;
  origen: 'eleventa' | 'web';
  cliente: string;
  atendio: string;
  total: number;
  devuelto: number;
  metodos: string;
  renglones: RenglonTicket[];
  /** Texto para buscar. */
  busqueda: string;
}

const METODOS: Record<string, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const num = (v: unknown) => Number(v) || 0;
const pesos = (v: number) => Math.round(v * 100) / 100;
const sinAcentos = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/**
 * En Eleventa los baños y domicilios de precio libre se cobran como «3.5 × $100»:
 * ahí la cantidad no son piezas y no se muestra.
 */
function renglonEleventa(l: { nombre: string; cantidad: number; precio: number }): RenglonTicket {
  const nombre = String(l.nombre || 'Sin nombre').replace(/^\d+-/, '');
  const servicio = servicioDeLinea(nombre);
  const cantidad = num(l.cantidad);
  let texto = nombre;
  if (servicio === 'pension' && cantidad > 1) texto = `${nombre} · ${cantidad} días`;
  else if (!['banio', 'domicilio'].includes(servicio) && cantidad !== 1) texto = `${cantidad} × ${nombre}`;
  return { texto, monto: pesos(cantidad * num(l.precio)) };
}

export function armarTickets(
  movimientos: MovimientoAnalitico[],
  visitas: Visita[],
  desde: string,
  hasta: string
): TicketHistorial[] {
  const porVisita = new Map((visitas || []).filter((v) => v?.id).map((v) => [v.id as string, v]));
  const tickets = new Map<string, TicketHistorial & { _metodos: Set<string> }>();
  const enRango = (movimientos || [])
    .filter((m) => m && m.activo !== false && m.fecha >= desde && m.fecha <= hasta)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

  for (const m of enRango) {
    if (m.tipo !== 'ingreso') continue;
    const clave = m.visitaId || m.id || `${m.fecha}-${m.createdAt}`;
    let t = tickets.get(clave);
    if (!t) {
      const v = m.visitaId ? porVisita.get(m.visitaId) : undefined;
      const eleventa = m.origenPdv === 'eleventa';
      let renglones: RenglonTicket[] = [];
      if (v?.lineas?.length) {
        renglones = v.lineas.map((l) => ({
          texto: num(l.cantidad) > 1 ? `${l.cantidad} × ${l.descripcion}` : l.descripcion,
          monto: num(l.monto),
        }));
      } else if (m.lineas?.length) {
        renglones = m.lineas.map(renglonEleventa);
      } else {
        renglones = [{ texto: m.concepto || 'Cobro', monto: num(m.monto) }];
      }
      const folio = eleventa ? /folio (\d+)/i.exec(m.concepto || '')?.[1] || '' : v?.folio || '';
      t = {
        clave,
        fecha: m.fecha,
        momento: m.createdAt || '',
        folio,
        origen: eleventa ? 'eleventa' : 'web',
        cliente: v?.esMostrador ? 'Mostrador' : [v?.cliente, v?.paciente].filter(Boolean).join(' · '),
        atendio: v?.atendidoPorNombre || '',
        total: 0,
        devuelto: 0,
        metodos: '',
        renglones,
        busqueda: '',
        _metodos: new Set<string>(),
      };
      tickets.set(clave, t);
    }
    t.total = pesos(t.total + num(m.monto));
    t._metodos.add(METODOS[m.metodoPago] || m.metodoPago);
  }

  // Devoluciones: salidas ligadas a un ticket del rango.
  for (const m of enRango) {
    const t = m.tipo === 'egreso' && m.visitaId ? tickets.get(m.visitaId) : undefined;
    if (t) t.devuelto = pesos(t.devuelto + num(m.monto));
  }

  return [...tickets.values()]
    .map(({ _metodos, ...t }) => ({
      ...t,
      metodos: [..._metodos].join(' y '),
      busqueda: sinAcentos([t.folio, t.cliente, t.atendio, ...t.renglones.map((r) => r.texto)].join(' ')),
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.momento.localeCompare(a.momento));
}

export function filtrarTickets(tickets: TicketHistorial[], busqueda: string): TicketHistorial[] {
  const q = sinAcentos(String(busqueda || '').trim());
  return q ? tickets.filter((t) => t.busqueda.includes(q)) : tickets;
}
