/**
 * Spec 147 — el corte en renglones: los mismos para la pantalla de «Cortes anteriores» y para el papel
 * de 80 mm. Los cortes de antes de la 147 solo traen el efectivo: lo que falta no se muestra.
 */
import { formatMoneyMx } from '../core/utils/periodo-filtro.util';
import { escapeHtml } from '../visitas/ticket-digital.util';
import { fechaTicketLegible } from '../visitas/pos-ticket-whatsapp.util';
import { CajaCorte } from './caja.models';

export interface CorteRenglon {
  label: string;
  valor: string;
  fuerte?: boolean;
  tono?: 'ok' | 'mal';
}

export interface CorteSeccion {
  titulo: string;
  renglones: CorteRenglon[];
}

const dinero = (n: unknown): string => formatMoneyMx(Number(n) || 0, 2);

export function textoDiferencia(n: number): string {
  const d = Math.round((Number(n) || 0) * 100) / 100;
  if (Math.abs(d) < 0.01) return 'Cuadra';
  return d > 0 ? `Sobran ${dinero(d)}` : `Faltan ${dinero(-d)}`;
}

function diferencia(n: number): CorteRenglon {
  return {
    label: 'Diferencia',
    valor: textoDiferencia(n),
    fuerte: true,
    tono: Math.abs(Number(n) || 0) < 0.01 ? 'ok' : 'mal',
  };
}

export function horaDeCorte(c: Pick<CajaCorte, 'createdAt'> | null | undefined): string {
  if (!c?.createdAt) return '';
  const d = new Date(c.createdAt);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export function tituloCorte(c: CajaCorte): string {
  const hora = horaDeCorte(c);
  return `${fechaTicketLegible(c.fecha)}${hora ? `, ${hora}` : ''}`;
}

export function seccionesCorte(c: CajaCorte): CorteSeccion[] {
  const out: CorteSeccion[] = [];
  if (c.totalCobrado != null) {
    const r: CorteRenglon[] = [
      { label: 'Efectivo', valor: dinero(c.cobradoEfectivo) },
      { label: 'Tarjeta', valor: dinero(c.cobradoTarjeta) },
      { label: 'Transferencia', valor: dinero(c.cobradoTransferencia) },
      { label: 'Total cobrado', valor: dinero(c.totalCobrado), fuerte: true },
      { label: 'Tickets', valor: String(c.tickets || 0) },
    ];
    if (c.descuentos) r.push({ label: 'Descuentos dados', valor: dinero(c.descuentos) });
    if (c.devoluciones) r.push({ label: 'Devoluciones', valor: dinero(c.devoluciones) });
    if (c.gastos) r.push({ label: 'Gastos', valor: dinero(c.gastos) });
    out.push({ titulo: 'Lo que se cobró', renglones: r });
  }

  const caja: CorteRenglon[] = [
    { label: 'Fondo inicial', valor: dinero(c.fondoInicial) },
    { label: 'Cobros en efectivo', valor: `+ ${dinero(c.ingresosEfectivo)}` },
    { label: 'Gastos y devoluciones', valor: `− ${dinero(c.egresosEfectivo)}` },
  ];
  if (c.entradasEfectivo) caja.push({ label: 'Efectivo que se metió', valor: `+ ${dinero(c.entradasEfectivo)}` });
  if (c.salidasEfectivo) caja.push({ label: 'Retiros del día', valor: `− ${dinero(c.salidasEfectivo)}` });
  caja.push(
    { label: 'Debe haber', valor: dinero(c.esperado), fuerte: true },
    { label: 'Se contó', valor: dinero(c.efectivoContado), fuerte: true },
    diferencia(c.diferencia)
  );
  if (c.retiroEfectivo) caja.push({ label: 'Se retiró al cerrar', valor: `− ${dinero(c.retiroEfectivo)}` });
  if (c.fondoSiguiente != null) caja.push({ label: 'Queda en caja', valor: dinero(c.fondoSiguiente), fuerte: true });
  out.push({ titulo: 'Efectivo en caja', renglones: caja });

  if (c.contadoTarjeta != null) {
    out.push({
      titulo: 'Terminal',
      renglones: [
        { label: 'Según el sistema', valor: dinero(c.esperadoTarjeta) },
        { label: 'Según la terminal', valor: dinero(c.contadoTarjeta) },
        diferencia(c.diferenciaTarjeta || 0),
      ],
    });
  }
  if (c.contadoTransferencia != null) {
    out.push({
      titulo: 'Transferencias',
      renglones: [
        { label: 'Según el sistema', valor: dinero(c.esperadoTransferencia) },
        { label: 'Según el banco', valor: dinero(c.contadoTransferencia) },
        diferencia(c.diferenciaTransferencia || 0),
      ],
    });
  }
  return out;
}

const CSS_CORTE_80 = `
@page { size: 80mm auto; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; color: #000; background: #fff; font: 12px/1.35 "Courier New", monospace; }
main { width: 72mm; margin: 0 auto; padding: 3mm 0 8mm; }
h1 { margin: 0; font-size: 15px; text-align: center; }
h2 { margin: 8px 0 2px; padding-top: 6px; border-top: 1px dashed #000; font-size: 12px; }
p { margin: 2px 0; }
.centro { text-align: center; }
.r { display: flex; justify-content: space-between; gap: 8px; }
.r span:last-child { white-space: nowrap; }
.f { font-weight: 700; }
.firma { margin-top: 14mm; border-top: 1px solid #000; padding-top: 2px; text-align: center; }
`;

/** Documento completo para la impresora de rollo de 80 mm. */
export function documentoCorte80(c: CajaCorte, clinica = 'KatzenVet'): string {
  const e = escapeHtml;
  const secciones = seccionesCorte(c)
    .map(
      (s) =>
        `<h2>${e(s.titulo)}</h2>` +
        s.renglones
          .map((r) => `<p class="r${r.fuerte ? ' f' : ''}"><span>${e(r.label)}</span><span>${e(r.valor)}</span></p>`)
          .join('')
    )
    .join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><title>Corte de caja</title><style>${CSS_CORTE_80}</style></head><body><main>
<h1>${e(clinica)}</h1>
<p class="centro">${c.complementario ? 'Corte de caja complementario' : 'Corte de caja'}</p>
<p class="centro">${e(tituloCorte(c))}</p>
${c.createdByNombre ? `<p class="centro">Hizo el corte: ${e(c.createdByNombre)}</p>` : ''}
${secciones}
${c.notas ? `<h2>Notas</h2><p>${e(c.notas)}</p>` : ''}
<p class="firma">Firma</p>
</main></body></html>`;
}
