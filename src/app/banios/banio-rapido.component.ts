import { StaffUsuarioLike } from '../shared/admin/staff-picker.models';
import { personalQueBana } from './asignar-peluquera.util';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subject, firstValueFrom } from 'rxjs';
import { take, takeUntil } from 'rxjs/operators';
import { ClientesService } from '../clientes/clientes.service';
import { AvisosService } from '../core/avisos/avisos.service';
import { LoadingService } from '../core/loading.service';
import { LoggerService } from '../core/logger.service';
import { Cliente, Paciente } from '../core/models';
import { getClienteNombreCompleto } from '../core/utils/cliente-search.util';
import { getPacienteClienteId } from '../core/utils/paciente-cliente.util';
import { filtrarPacientesPickerDual, ordenarPacientesPorNombre } from '../core/utils/paciente-search.util';
import { DefaultsBanioService } from '../finanzas/defaults-banio.service';
import {
  DefaultsBanioPorTamano,
  TAMANO_PERRO_LABELS,
  TAMANOS_PERRO_ORDEN,
  emptyDefaultsBanio,
} from '../finanzas/defaults-banio.models';
import { resolverPrefillBanioPorTamano } from '../finanzas/banio-prefill.util';
import { PlantillaCosto } from '../finanzas/plantilla-costo.models';
import { PlantillaCostoService } from '../finanzas/plantilla-costo.service';
import { PacientesService } from '../pacientes/pacientes.service';
import {
  AltaRapidaPickerDeps,
  crearClienteRapidoDesdePicker,
  crearMascotaRapidaDesdePicker,
} from '../shared/admin/alta-rapida-picker.helper';
import { filtrarClientesTelefonoPrimero } from '../shared/admin/cliente-picker-search.util';
import { normalizeAlergias } from '../shared/alergias/alergias.util';
import { formatLocalDateToIso, formatearFechaLocalEs } from '../shared/datepicker/datepicker.util';
import { prefillCapturaRapidaBanio } from './banio-captura-rapida.util';
import { precioAnteriorBanio } from './banio-precio-anterior.util';
import {
  MascotaParaBanio,
  Peluquera,
  UltimoBanio,
  datosBanioRapido,
  peluquerasRecientes,
  tamanoDeMascota,
  ultimoBanioDe,
} from './banio-rapido.util';
import {
  TIPOS_SERVICIO_COMPLETO,
  TIPOS_SERVICIO_RAPIDO,
  buscarOpcionTipoServicioBanio,
  ordenarServiciosBanio,
} from './banio-tipos-servicio.util';
import { otrasMascotasDelDueno } from './banio-varias-mascotas.util';
import { BaniosService } from './banios.service';

type Momento = 'ahora' | 'tarde' | 'otro';
type MascotaElegida = MascotaParaBanio & { ficha: Paciente };

/** Spec 146 — alta de baño siempre a la vista: mascota, servicio y guardar. Lo demás es opcional. */
@Component({
  selector: 'app-banio-rapido',
  templateUrl: './banio-rapido.component.html',
  styleUrls: ['./banio-rapido.component.scss'],
})
export class BanioRapidoComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  @ViewChild('campo') campo?: ElementRef<HTMLInputElement>;
  /** Historial de baños, para repetir lo último y sugerir el precio. */
  @Input() banios: ReadonlyArray<Record<string, any>> = [];
  @Input() usuarios: StaffUsuarioLike[] = [];
  /** Abre el diálogo completo con la mascota ya puesta. */
  @Output() masOpciones = new EventEmitter<Record<string, string>>();

  /** Primero los completos (baño con corte, baño…), que son los de diario. */
  readonly opciones = [...TIPOS_SERVICIO_COMPLETO, ...TIPOS_SERVICIO_RAPIDO];
  readonly tamanos = TAMANOS_PERRO_ORDEN;
  readonly tamanoLabels = TAMANO_PERRO_LABELS;
  readonly momentos: { id: Momento; texto: string }[] = [
    { id: 'ahora', texto: 'Ahora' },
    { id: 'tarde', texto: 'Más tarde' },
    { id: 'otro', texto: 'Otro día' },
  ];

  private pacientes: Paciente[] = [];
  private clientes = new Map<string, Cliente>();
  private costos: DefaultsBanioPorTamano = emptyDefaultsBanio();
  private plantillas: PlantillaCosto[] = [];

  texto = '';
  resultados: Paciente[] = [];
  duenos: Cliente[] = [];
  mascota: MascotaElegida | null = null;
  pideTamano = false;
  ultimo: UltimoBanio | null = null;
  servicios: string[] = [];
  precio: number | null = null;
  private precioManual = false;
  momento: Momento = 'ahora';
  dia = '';
  hora = '';
  /** Se queda puesta para el siguiente baño: casi siempre captura la misma. */
  peluquera: Peluquera | null = null;
  peluqueras: Peluquera[] = [];
  otras: { id: string; nombre: string; raw: Record<string, any> }[] = [];
  tambien = new Set<string>();
  guardando = false;
  guardado: { texto: string; ids: string[] } | null = null;

  constructor(
    private baniosService: BaniosService,
    private pacientesService: PacientesService,
    private clientesService: ClientesService,
    private defaultsBanio: DefaultsBanioService,
    private plantillaCosto: PlantillaCostoService,
    private dialog: MatDialog,
    private loadingService: LoadingService,
    private avisos: AvisosService,
    private logger: LoggerService
  ) {}

  ngOnInit(): void {
    this.pacientesService
      .getPacientes()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (p) => {
          this.pacientes = (p || []) as Paciente[];
          if (this.texto) this.buscar(this.texto);
        },
        error: (e) => this.mostrarError(e, 'cargar las mascotas'),
      });
    this.clientesService
      .getClientes()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (c) => {
          this.clientes = new Map(((c || []) as Cliente[]).map((x) => [String(x.id), x]));
          if (this.texto) this.buscar(this.texto);
        },
        error: (e) => this.mostrarError(e, 'cargar los dueños'),
      });
    void this.cargarCostos();
  }

  ngAfterViewInit(): void {
    // Con teclado físico se abre listo para escribir; en celular el teclado taparía la lista del día.
    if (window.matchMedia?.('(pointer: fine)').matches) setTimeout(() => this.campo?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Costo interno por tamaño (Finanzas): no se muestra; si falla, el baño se guarda sin él. */
  private async cargarCostos(): Promise<void> {
    try {
      [this.costos, this.plantillas] = await Promise.all([
        this.defaultsBanio.getDefaultsOnce(),
        firstValueFrom(this.plantillaCosto.getPlantillas().pipe(take(1))),
      ]);
    } catch (error) {
      this.logger.error('Baño rápido: sin costos por tamaño', error);
    }
  }

  // ---------- Mascota ----------

  private clienteDe(p: Paciente): Cliente | undefined {
    return this.clientes.get(getPacienteClienteId(p) || '');
  }

  nombreCliente(c: Cliente): string {
    return getClienteNombreCompleto(c);
  }

  detalle(p: Paciente): string {
    const c = this.clienteDe(p);
    return [p.raza || p.especie, c && getClienteNombreCompleto(c)].filter(Boolean).join(' · ');
  }

  buscar(texto: string): void {
    this.texto = texto;
    this.guardado = null;
    if (texto.trim().length < 2) {
      this.resultados = [];
      this.duenos = [];
      return;
    }
    const dueno = (p: Paciente): string => {
      const c = this.clienteDe(p);
      return c ? `${getClienteNombreCompleto(c)} ${c.telefono || ''}` : '';
    };
    this.resultados = ordenarPacientesPorNombre(
      filtrarPacientesPickerDual(this.pacientes, null, texto, dueno),
      texto
    ).slice(0, 6);
    this.duenos = filtrarClientesTelefonoPrimero([...this.clientes.values()], texto)
      .filter((c) => (c as { activo?: boolean }).activo !== false)
      .slice(0, 2);
  }

  elegir(p: Paciente, dueno = this.clienteDe(p)): void {
    const id = String(p.id);
    const clienteId = String(dueno?.id || getPacienteClienteId(p) || '');
    const tamano = tamanoDeMascota(p as Record<string, any>);
    this.mascota = {
      id,
      nombre: p.nombre || 'Sin nombre',
      clienteId,
      cliente: dueno ? getClienteNombreCompleto(dueno) : '',
      alergias: normalizeAlergias(p),
      tamano,
      ficha: p,
    };
    this.pideTamano = !tamano && /can|perr/i.test(String(p.especie || ''));
    this.ultimo = ultimoBanioDe(this.banios, id);
    this.otras = otrasMascotasDelDueno(
      this.pacientes.filter(
        (x) => getPacienteClienteId(x) === clienteId && String((x as any).estado).toLowerCase() !== 'fallecido'
      ),
      id
    );
    const hoy = new Date();
    const recientes = peluquerasRecientes(
      this.banios,
      formatLocalDateToIso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 60))
    );
    this.peluqueras = personalQueBana(this.usuarios, recientes).sugeridas;
    this.guardado = null;
  }

  esPeluquera(p: Peluquera): boolean {
    return this.peluquera?.id === p.id && this.peluquera.nombre === p.nombre;
  }

  elegirPeluquera(p: Peluquera): void {
    this.peluquera = this.esPeluquera(p) ? null : p;
  }

  limpiar(): void {
    this.texto = '';
    this.resultados = [];
    this.duenos = [];
    this.mascota = null;
    this.ultimo = null;
    this.servicios = [];
    this.precio = null;
    this.precioManual = false;
    this.momento = 'ahora';
    this.otras = [];
    this.tambien.clear();
    setTimeout(() => this.campo?.nativeElement.focus());
  }

  // ---------- Alta normal de dueño o mascota: al guardar, la mascota queda elegida ----------

  private get altas(): AltaRapidaPickerDeps {
    return {
      dialog: this.dialog,
      clientesService: this.clientesService,
      pacientesService: this.pacientesService,
      loadingService: this.loadingService,
      picker: {
        seleccionarClienteExterno: () => undefined,
        seleccionarPacienteExterno: (p: Paciente, c?: Cliente) => this.elegir(p, c),
      } as unknown as AltaRapidaPickerDeps['picker'],
    };
  }

  duenoNuevo(): void {
    void crearClienteRapidoDesdePicker(this.altas, this.texto.trim());
  }

  mascotaNuevaDe(c: Cliente): void {
    void crearMascotaRapidaDesdePicker(this.altas, c);
  }

  // ---------- Servicio y precio ----------

  repetir(): void {
    if (!this.ultimo) return;
    this.servicios = [...this.ultimo.servicios];
    this.precio = this.ultimo.precio || null;
    this.precioManual = false;
  }

  get esRepetido(): boolean {
    const u = this.ultimo;
    return (
      !!u &&
      u.servicios.length === this.servicios.length &&
      u.servicios.every((s) => this.servicios.includes(s)) &&
      (this.precio || 0) === u.precio
    );
  }

  alternarServicio(valor: string): void {
    this.servicios = ordenarServiciosBanio(
      this.servicios.includes(valor) ? this.servicios.filter((s) => s !== valor) : [...this.servicios, valor]
    );
    if (!this.precioManual) this.precio = this.precioDe(this.mascota?.id || '', this.servicios);
  }

  /** Lo que se cobró la última vez por ese mismo servicio; si no hay, se deja vacío. */
  private precioDe(pacienteId: string, servicios: string[]): number | null {
    if (!servicios.length) return null;
    const suyos = this.banios
      .filter((b) => b['paciente_id'] === pacienteId)
      .map((b) => ({ ...b, fecha_banio: b['fecha_banio_iso'] || b['fecha_banio'] }));
    const anterior = precioAnteriorBanio(suyos, { tipoServicio: servicios[0] });
    return anterior?.mismoServicio ? anterior.precio : null;
  }

  ponerPrecio(valor: number | null): void {
    this.precio = valor;
    this.precioManual = valor !== null;
  }

  textoServicios(servicios: string[]): string {
    return servicios
      .map((s) => buscarOpcionTipoServicioBanio(s)?.label || s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' '))
      .join(' + ');
  }

  fecha(iso: string): string {
    return formatearFechaLocalEs(iso);
  }

  // ---------- Cuándo ----------

  elegirMomento(m: Momento): void {
    this.momento = m;
    const ahora = new Date();
    if (m === 'tarde') {
      this.hora = `${String(Math.min(ahora.getHours() + 1, 23)).padStart(2, '0')}:00`;
    } else if (m === 'otro') {
      this.dia = formatLocalDateToIso(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1));
      this.hora = '10:00';
    }
  }

  // ---------- Otras mascotas del mismo dueño ----------

  alternarOtra(id: string): void {
    if (!this.tambien.delete(id)) this.tambien.add(id);
  }

  /** Cada una repite su último baño; si no tiene, lleva el mismo servicio y queda sin precio. */
  private planDeOtra(id: string): { servicios: string[]; precio: number | null } {
    const u = ultimoBanioDe(this.banios, id);
    return u
      ? { servicios: u.servicios, precio: u.precio || null }
      : { servicios: this.servicios, precio: this.precioDe(id, this.servicios) };
  }

  get textosOtras(): string[] {
    return this.otras
      .filter((o) => this.tambien.has(o.id))
      .map((o) => {
        const plan = this.planDeOtra(o.id);
        const que = plan.servicios.length ? this.textoServicios(plan.servicios) : 'el mismo servicio';
        return `${o.nombre}: ${que}${plan.precio ? `, $${plan.precio}` : ', precio al terminar'}`;
      });
  }

  // ---------- Guardar ----------

  paraDialogo(): Record<string, string> {
    const m = this.mascota;
    return m ? { paciente_id: m.id, paciente: m.nombre, cliente_id: m.clienteId, cliente: m.cliente } : {};
  }

  async guardar(): Promise<void> {
    const m = this.mascota;
    if (!m || !this.servicios.length || this.guardando) return;
    if (!m.clienteId) {
      this.avisos.revisa(`${m.nombre} no tiene dueño en su ficha. Agrégalo en Pacientes.`, 'Falta el dueño');
      return;
    }
    const cuando = prefillCapturaRapidaBanio();
    if (this.momento !== 'ahora') {
      if (!this.hora || (this.momento === 'otro' && !this.dia)) {
        this.avisos.revisa('Elige el día y la hora del baño.', 'Falta cuándo');
        return;
      }
      cuando.hora_banio = this.hora;
      if (this.momento === 'otro') cuando.fecha_banio = this.dia;
    }

    const plan = [{ mascota: m as MascotaParaBanio, servicios: this.servicios, precio: this.precio }];
    for (const o of this.otras.filter((x) => this.tambien.has(x.id))) {
      plan.push({
        mascota: {
          id: o.id,
          nombre: o.nombre,
          clienteId: m.clienteId,
          cliente: m.cliente,
          alergias: normalizeAlergias(o.raw),
          tamano: tamanoDeMascota(o.raw),
        },
        ...this.planDeOtra(o.id),
      });
    }

    this.guardando = true;
    const ids: string[] = [];
    const nombres: string[] = [];
    try {
      for (const p of plan) {
        const costo = resolverPrefillBanioPorTamano(p.mascota.tamano, this.costos, this.plantillas).costoEstimado;
        const banio = datosBanioRapido(p.mascota, cuando, p.servicios, p.precio, costo, this.peluquera);
        // «Ahora» = la mascota ya está aquí: sale con «Ya llegó», lista para empezar (spec 143).
        ids.push(
          await this.baniosService.crearBanio(this.momento === 'ahora' ? { ...banio, llegada_at: Date.now() } : banio)
        );
        nombres.push(p.mascota.nombre);
      }
      if (this.pideTamano && m.tamano) {
        await this.pacientesService
          .actualizarPaciente(m.id, { tamano_perro: m.tamano } as any)
          .catch((e) => this.logger.error('Baño rápido: no se guardó el tamaño en la ficha', e));
      }
      this.terminarAlta(ids, nombres);
    } catch (error) {
      const falto = plan[ids.length]?.mascota.nombre || m.nombre;
      if (ids.length) this.terminarAlta(ids, nombres);
      this.mostrarError(error, `guardar el baño de ${falto}`);
    } finally {
      this.guardando = false;
    }
  }

  private terminarAlta(ids: string[], nombres: string[]): void {
    const dia =
      this.momento === 'otro'
        ? ` para el ${this.fecha(this.dia)}`
        : this.peluquera
          ? ` con ${this.peluquera.nombre}`
          : ' en Falta acomodar';
    const lista =
      nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : nombres[0];
    this.limpiar();
    this.guardado = { ids, texto: `${lista} ${nombres.length > 1 ? 'quedaron' : 'quedó'}${dia}.` };
  }

  /** «Deshacer» se quita en cuanto alguno ya se empezó: ya no es un error de captura. */
  get puedeDeshacer(): boolean {
    const ids = this.guardado?.ids || [];
    return ids.length > 0 && !this.banios.some((b) => ids.includes(b['id']) && b['estado'] !== 'programado');
  }

  async deshacer(): Promise<void> {
    if (!this.guardado || !this.puedeDeshacer || this.guardando) return;
    this.guardando = true;
    try {
      await Promise.all(this.guardado.ids.map((id) => this.baniosService.bajaLogicaBanio(id)));
      this.guardado = null;
    } catch (error) {
      this.mostrarError(error, 'deshacer');
    } finally {
      this.guardando = false;
    }
  }

  private mostrarError(error: unknown, accion: string): void {
    this.logger.error(`Baño rápido: ${accion}`, error);
    void this.avisos.error(error, accion);
  }

  trackId(_: number, x: { id?: string }): string {
    return String(x.id);
  }
}
