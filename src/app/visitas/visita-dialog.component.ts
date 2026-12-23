import { Component, Inject, OnDestroy, OnInit, ViewChild, ViewEncapsulation, inject } from '@angular/core';
import { Router } from '@angular/router';
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Subject, firstValueFrom } from 'rxjs';
import { take, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { ErrorMessagesService } from '../core/error-messages.service';
import { LoadingService, LOADING_MESSAGES } from '../core/loading.service';
import {
  filtrarProductos,
  productoSinStock,
  productoStockBajo,
  productoDescuentaInventarioPos,
} from '../core/utils/producto-search.util';
import { ADMIN_DIALOG_CONFIRM, ADMIN_DIALOG_DETAIL } from '../core/config/admin-ui.config';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { CurrentStaffService } from '../core/services/current-staff.service';
import { Cliente, Paciente } from '../core/models';
import { getClienteNombreCompleto } from '../core/utils/cliente-search.util';
import { ClientesService } from '../clientes/clientes.service';
import { domicilioYaEnLineas, lineaDomicilio } from '../domicilios/domicilio-linea.util';
import type { DomicilioDialogData } from '../domicilios/dialog/domicilio-dialog.component';
import { abrirDomicilioDialog } from '../domicilios/domicilio-dialog.launcher';
import { ClienteDialogComponent } from '../clientes/cliente-dialog.component';
import { PacienteAdminDialogComponent } from '../pacientes-admin/paciente-admin-dialog.component';
import { ClientePacientePickerComponent } from '../shared/admin/cliente-paciente-picker.component';
import { CajaService } from '../finanzas/caja.service';
import { ClinicConfigService } from '../core/services/clinic-config.service';
import { CLINICA_NOMBRE_DEFAULT } from '../core/utils/clinica-config.util';
import { CajaMetodoPago } from '../finanzas/caja.models';
import { PartePagoMixto, calcularCambioEfectivo, pagoIncluyeEfectivo } from './pos-pago-mixto.util';
import {
  CTX_ERROR_COBRAR_VISITA,
  CTX_ERROR_GUARDAR_VISITA,
  construirEstadoPostCobro,
  ejecutarFlujoCobro,
  ejecutarFlujoGuardar,
  validarPrecondicionesCobro,
} from './pos-orquestacion.util';
import { ejecutarPersistirVisita } from './pos-persistir.util';
import { telefonoWhatsAppValido } from './pos-ticket-whatsapp.util';
import { Ticket80View, buildTicket80View } from './ticket-80mm.util';
import { compartirTicketWhatsAppPdf, descargarPdfTicket, imprimirTicketDigital } from './ticket-digital.util';
import { KatzenSwal } from '../core/ui/katzen-swal';
import { puedeDevolverLinea } from './pos-devolucion.util';
import { DefaultsBanioService } from '../finanzas/defaults-banio.service';
import { emptyDefaultsBanio, DefaultsBanioPorTamano, TamanoPerroBanio } from '../finanzas/defaults-banio.models';
import { PlantillaCostoService } from '../finanzas/plantilla-costo.service';
import { PlantillaCosto } from '../finanzas/plantilla-costo.models';
import { ProductoPeluqueria, TipoServicio } from '../shared/banio.model';
import { ClientePacienteSelection } from '../shared/admin/cliente-paciente-picker.models';
import { StaffPickerFields } from '../shared/admin/staff-picker.models';
import { environment } from '../../environments/environment';
import { MOCK_PRODUCTOS_POS } from './pos-catalogo-demo.data';
import { Producto } from '../shared/inventario.models';
import { PacientesService } from '../pacientes/pacientes.service';
import { InventarioService } from '../inventario/inventario.service';
import { BaniosService } from '../banios/banios.service';
import { PensionService } from '../pension/pension.service';
import { ServicioClinica } from '../servicios-clinica/servicios-clinica.models';
import { ServiciosClinicaService } from '../servicios-clinica/servicios-clinica.service';
import {
  COPY_BANIO_EN_FINANZAS,
  COPY_PRECIO_SERVICIO,
  categoriaLineaDesdeServicioClinica,
  esDecisionPrecioServicio,
  esServicioDomicilio as servicioEsDomicilio,
  hayServicioConsultaConPrecio,
  iconoTipoServicioClinica,
  labelTipoServicioClinica,
  resolverLineaServicioClinica,
  serviciosParaRielConsulta,
  tipoEfectivoServicioClinica,
} from '../servicios-clinica/servicios-clinica.util';
import { normalizeAlergias } from '../shared/alergias/alergias.util';
import {
  Visita,
  VisitaLinea,
  VisitaLineaCategoria,
  VISITA_ESTADO_LABELS,
  VISITA_LINEA_CATEGORIA_LABELS,
} from './visitas.models';
import { VisitasService } from './visitas.service';
import {
  ajustarCantidadLinea,
  cantidadLinea,
  contarArticulos,
  hoyLocalIsoDate,
  nuevaLineaId,
  recalcularVisita,
  roundMoney,
} from './visitas.util';
import { DescuentoDialogComponent } from './descuento-dialog.component';
import { montoSinDescuento, totalDescuento } from './descuento.util';
import { snapshotEconomiaLinea } from '../core/utils/precio-margen.util';
import { MENSAJE_KIT_SIN_BOM, productoEsKit, resolverVentaKit, stockReservadoEnCarrito } from './pos-kit-bom.util';
import {
  BanioPendienteTicket,
  banioYaEnLineas,
  descripcionLineaBanio,
  filtrarBaniosPendientesTicket,
  vincularBaniosHuerfanosEnLineas,
} from './pendientes-visita.util';
import {
  ClinicoPendienteTicket,
  clinicoYaEnLineas,
  descripcionLineaClinico,
  filtrarHistorialesPendientesTicket,
  filtrarVacunasPendientesTicket,
  vincularClinicosHuerfanosEnLineas,
} from './pendientes-clinicos.util';
import { PensionPendienteTicket, filtrarPensionesPendientesTicket, pensionYaEnLineas } from './pendientes-pension.util';
import { VacunasService } from '../vacunas/vacunas.service';
import { HistorialesService } from '../historiales/historiales.service';
import {
  CLIENTE_MOSTRADOR_ID,
  CLIENTE_MOSTRADOR_NOMBRE,
  esClienteMostrador,
  esVisitaMostrador,
} from './visita-mostrador.util';
import { promptMontoVisita } from './visita-atalho.util';
import { PosRiel, filtrarProductosPorRiel, mensajeRielBloqueado, puedeUsarRiel } from './pos-rieles.util';
import {
  COPY_BANIO_AJUSTABLE,
  COPY_PRECIO_INVENTARIO,
  encontrarProductoConsulta,
  esDecisionPrecioInventario,
  filtrarCatalogoPorCategoria,
  inferirTamanoBanio,
  resolverAtajoConsulta,
  resolverPrecioBanioPos,
} from './pos-precios.util';
import {
  BANNER_CATALOGO_DEMO_POS,
  debeMostrarCatalogoDemoPos,
  esIdProductoDemoPos,
  esProductoDemoPos,
  mezclarCatalogoPos,
} from './pos-catalogo-demo.util';
import { iconoPlaceholderPos, kindPlaceholderLinea, kindPlaceholderProducto, urlFotoProducto } from './pos-foto.util';
import {
  mensajeRequiereClientePara as buildMensajeRequiereCliente,
  origenLineaHint as buildOrigenLineaHint,
  partesDescripcionLineaTicket,
} from './pos-copy.util';
import { resolverDestinoPaso, resolverPasoInicial } from './pos-wizard.util';
import {
  accionBloqueoHint as buildAccionBloqueoHint,
  chipClienteLabel as buildChipClienteLabel,
  cobrarBloqueoHint as buildCobrarBloqueoHint,
  cobrarLabel as buildCobrarLabel,
  guardarBloqueoHint as buildGuardarBloqueoHint,
  hintBloqueCliente as buildHintBloqueCliente,
  inventarioHint as buildInventarioHint,
  puedeCobrarPos,
  puedeGuardarPos,
  subtituloPos as buildSubtituloPos,
  whatsappHint as buildWhatsappHint,
  PosBloqueoCtx,
} from './pos-bloqueo.util';
import { formatMoneyMx } from '../core/utils/periodo-filtro.util';
import {
  PosSheetModo,
  abrirSheetCarrito as buildAbrirSheetCarrito,
  abrirSheetLinea as buildAbrirSheetLinea,
  abrirSheetProducto as buildAbrirSheetProducto,
  abrirSheetScanner as buildAbrirSheetScanner,
  cerrarPosSheet,
  deltaCantidadConfirmSheet,
  montoPreviewPosSheet,
  puedeQuitarLineaSheet,
  resolverProductoEscaneado,
  sheetQtyMas,
  sheetQtyMenos,
  tituloPosSheet,
} from './pos-sheet.util';
import { PosSheetCarritoFila } from './pos-sheet-carrito.component';

@Component({
  selector: 'app-visita-dialog',
  templateUrl: './visita-dialog.component.html',
  styleUrls: ['./visita-dialog.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class VisitaDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  form: FormGroup;
  lineaForm: FormGroup;
  productoForm: FormGroup;
  cobroForm: FormGroup;
  readonly catalogSearch = new FormControl('');
  loading = false;
  esEdicion = false;
  soloLectura = false;
  visitaId: string | null = null;
  /** Spec 123 — ids de las líneas tal como vinieron del servidor (para no pisar las de otros al guardar). */
  private lineasCargadasIds: string[] = [];
  lineas: VisitaLinea[] = [];
  pagado = 0;
  estadoLabel = VISITA_ESTADO_LABELS.abierta;
  alergiasPaciente: string[] = [];
  pendientesBanio: BanioPendienteTicket[] = [];
  /** Spec 086 — vacunas/historiales pendientes del cliente hoy. */
  pendientesClinicos: ClinicoPendienteTicket[] = [];
  /** Spec 091 — estancias de pensión por cobrar del cliente. */
  pendientesPension: PensionPendienteTicket[] = [];
  mostrandoProducto = false;
  modoMostrador = false;
  pasoWizard = 1;
  productoSel: Producto | null = null;
  mostrarDetalles = false;
  posTab: PosRiel = 'petshop';
  rielHint = '';
  productosCatalogo: Producto[] = [];
  serviciosCatalogo: ServicioClinica[] = [];
  cargandoCatalogo = true;
  private catalogoLoadingActivo = false;
  muestraCatalogoDemo = false;
  readonly bannerCatalogoDemo = BANNER_CATALOGO_DEMO_POS;
  sheetModo: PosSheetModo = 'producto';
  sheetAbierta = false;
  sheetProducto: Producto | null = null;
  sheetLinea: VisitaLinea | null = null;
  sheetQty = 1;
  scannerCodigo = '';
  /**
   * Spec 065 — venta rápida: el cliente se pide solo cuando se agrega un servicio clínico.
   * `accionPendiente` guarda el riel al que se vuelve tras resolver dueño + mascota.
   */
  accionPendiente: { riel: PosRiel } | null = null;
  mensajeRequiereCliente = '';
  telefonoCliente = '';
  telefonoWhatsApp = '';
  resultadoCobro: { visitaId: string; cobrado: true; parcial: boolean } | null = null;
  ultimoPago: { partes: PartePagoMixto[]; saldoPendiente: number } | null = null;
  folioTicket = '';
  ultimoRecibido: number | null = null;
  ultimoCambio: number | null = null;
  @ViewChild(ClientePacientePickerComponent) picker?: ClientePacientePickerComponent;
  readonly productoSinStockFn = productoSinStock;
  readonly staffPickerFields: StaffPickerFields = {
    uidField: 'atendidoPorUid',
    nombreField: 'atendidoPorNombre',
  };

  readonly categoriaLabels = VISITA_LINEA_CATEGORIA_LABELS;
  readonly estadoLabels = VISITA_ESTADO_LABELS;
  readonly categorias: VisitaLineaCategoria[] = [
    'consulta',
    'vacuna',
    'banio',
    'corte',
    'venta_producto',
    'pension',
    'cirugia',
    'otro',
  ];

  readonly copyPrecioInventario = COPY_PRECIO_INVENTARIO;
  readonly copyPrecioServicio = COPY_PRECIO_SERVICIO;
  readonly copyBanioAjustable = COPY_BANIO_AJUSTABLE;
  readonly copyBanioEnFinanzas = COPY_BANIO_EN_FINANZAS;
  private defaultsBanio: DefaultsBanioPorTamano = emptyDefaultsBanio();
  private plantillasCosto: PlantillaCosto[] = [];
  private tiposServicio: TipoServicio[] = [];
  private productosPeluqueria: ProductoPeluqueria[] = [];
  tamanoPaciente: TamanoPerroBanio | '' = '';
  precioBanioDefault: number | null = null;
  clinicaNombre = CLINICA_NOMBRE_DEFAULT;

  readonly metodosPago: Array<{ value: CajaMetodoPago; label: string; icon: string }> = [
    { value: 'efectivo', label: 'Efectivo', icon: 'payments' },
    { value: 'tarjeta', label: 'Tarjeta', icon: 'credit_card' },
    { value: 'transferencia', label: 'Transferencia', icon: 'account_balance' },
  ];

  get totales() {
    return recalcularVisita({ lineas: this.lineas, pagado: this.pagado });
  }

  get artsCount(): number {
    return contarArticulos(this.lineas);
  }

  get contextoRiel() {
    return {
      modoMostrador: this.modoMostrador,
      clienteId: String(this.form?.get('cliente_id')?.value || ''),
      pacienteId: String(this.form?.get('paciente_id')?.value || ''),
    };
  }

  get productosFiltrados(): Producto[] {
    const base = filtrarProductosPorRiel(this.productosCatalogo, this.posTab);
    return filtrarProductos(base, this.catalogSearch.value);
  }

  get medicamentosFiltrados(): Producto[] {
    return filtrarProductos(
      filtrarCatalogoPorCategoria(filtrarProductosPorRiel(this.productosCatalogo, 'consulta'), 'medicamento'),
      this.catalogSearch.value
    );
  }

  get vacunasFiltradas(): Producto[] {
    return filtrarProductos(
      filtrarCatalogoPorCategoria(filtrarProductosPorRiel(this.productosCatalogo, 'consulta'), 'vacuna'),
      this.catalogSearch.value
    );
  }

  get clinicosOtrosFiltrados(): Producto[] {
    const consultaId = this.atajoConsultaProducto?.id;
    const base = filtrarProductosPorRiel(this.productosCatalogo, 'consulta').filter(
      (p) => p.categoria !== 'medicamento' && p.categoria !== 'vacuna' && p.id !== consultaId
    );
    return filtrarProductos(base, this.catalogSearch.value);
  }

  get atajoConsultaProducto(): Producto | null {
    return encontrarProductoConsulta(this.productosCatalogo);
  }

  get atajoConsultaPrecio(): number | null {
    const d = resolverAtajoConsulta(this.productosCatalogo);
    return esDecisionPrecioInventario(d) ? d.monto : null;
  }

  get atajoConsultaPideMonto(): boolean {
    return this.atajoConsultaPrecio == null;
  }

  get hayConsultaCatalogo(): boolean {
    return hayServicioConsultaConPrecio(this.serviciosCatalogo);
  }

  get serviciosConsultaFiltrados(): ServicioClinica[] {
    return serviciosParaRielConsulta(this.serviciosCatalogo, this.catalogSearch.value);
  }

  get tituloPos(): string {
    if (this.resultadoCobro) return this.resultadoCobro.parcial ? 'Pago parcial' : 'Venta cobrada';
    if (this.soloLectura) return 'Ticket cerrado';
    return this.esEdicion ? 'Caja' : 'Nueva venta';
  }

  get subtituloPos(): string {
    return buildSubtituloPos({
      resultadoCobro: this.resultadoCobro,
      modoMostrador: this.modoMostrador,
      cliente: String(this.form.get('cliente')?.value || ''),
      paciente: String(this.form.get('paciente')?.value || ''),
    });
  }

  get chipClienteLabel(): string {
    return buildChipClienteLabel({
      modoMostrador: this.modoMostrador,
      cliente: String(this.form.get('cliente')?.value || ''),
      paciente: String(this.form.get('paciente')?.value || ''),
    });
  }

  /** Spec 065 — copy del bloque «¿Es cliente / trae mascota?». */
  get hintBloqueCliente(): string {
    return buildHintBloqueCliente(this.mensajeRequiereCliente);
  }

  get tieneClienteReal(): boolean {
    return !this.modoMostrador && !!String(this.form.get('cliente_id')?.value || '').trim();
  }

  get tienePaciente(): boolean {
    return !!String(this.form.get('paciente_id')?.value || '').trim();
  }

  /** Bloque WhatsApp visible tras cobrar (o en ticket cerrado con pagos). */
  /** Bloque «Ticket digital» del paso Cobrar (PDF / Imprimir / WhatsApp). El pie no los repite (spec 096). */
  get bloqueTicketDigitalVisible(): boolean {
    return (this.pasoWizard === 3 || this.soloLectura) && this.puedeEnviarWhatsApp;
  }

  get puedeEnviarWhatsApp(): boolean {
    return !!this.visitaId && (!!this.resultadoCobro || (this.soloLectura && this.totales.pagado > 0));
  }

  ticketWhatsAppInput() {
    const raw = this.form.getRawValue();
    const esMostrador = this.modoMostrador || esClienteMostrador(raw.cliente_id);
    const recibido =
      this.ultimoRecibido != null
        ? this.ultimoRecibido
        : this.incluyeEfectivo
          ? Number(this.cobroForm.get('recibidoEfectivo')?.value) || this.montoEfectivoCobro
          : null;
    const cambio =
      this.ultimoCambio != null ? this.ultimoCambio : this.incluyeEfectivo ? this.cambioEfectivo.cambio : null;
    return {
      fecha: String(raw.fecha || hoyLocalIsoDate()),
      visitaId: this.visitaId,
      folio: this.folioTicket || undefined,
      cliente: esMostrador ? '' : String(raw.cliente || ''),
      esMostrador,
      paciente: esMostrador ? '' : String(raw.paciente || ''),
      // El ticket enseña el precio normal y el descuento aparte; lo devuelto va a lo que de verdad se regresó.
      lineas: this.lineas.map((l) => (l.fueDevuelto ? l : { ...l, monto: montoSinDescuento(l) })),
      descuento: this.descuentoTotal,
      pagos: this.ultimoPago?.partes || [],
      recibido,
      cambio,
      saldoPendiente: this.ultimoPago?.saldoPendiente ?? this.totales.saldo,
      clinica: this.clinicaNombre,
    };
  }

  get ticket80(): Ticket80View {
    return buildTicket80View(this.ticketWhatsAppInput());
  }

  get whatsappTelefonoValido(): boolean {
    return telefonoWhatsAppValido(this.telefonoWhatsApp);
  }

  get whatsappHint(): string {
    return buildWhatsappHint({
      modoMostrador: this.modoMostrador,
      telefonoCliente: this.telefonoCliente,
    });
  }

  get cobrarLabel(): string {
    const t = this.totales;
    return buildCobrarLabel(t.saldo, t.pagado, (n) => this.formatMoney(n));
  }

  get incluyeEfectivo(): boolean {
    return pagoIncluyeEfectivo(
      this.cobroForm.get('metodoPago')?.value,
      !!this.cobroForm.get('mixto')?.value,
      Number(this.cobroForm.get('montoEfectivo')?.value) || 0
    );
  }

  get montoEfectivoCobro(): number {
    if (this.cobroForm.get('mixto')?.value) {
      return Number(this.cobroForm.get('montoEfectivo')?.value) || 0;
    }
    if (this.cobroForm.get('metodoPago')?.value === 'efectivo') {
      return Number(this.cobroForm.get('monto')?.value) || this.totales.saldo;
    }
    return 0;
  }

  get cambioEfectivo(): { ok: boolean; cambio: number; error?: string } {
    const recibido = Number(this.cobroForm.get('recibidoEfectivo')?.value);
    const rec = Number.isFinite(recibido) && recibido > 0 ? recibido : this.montoEfectivoCobro;
    return calcularCambioEfectivo(rec, this.montoEfectivoCobro);
  }

  private posBloqueoCtx(): PosBloqueoCtx {
    const t = this.totales;
    return {
      soloLectura: this.soloLectura,
      modoMostrador: this.modoMostrador,
      mensajeRequiereCliente: this.mensajeRequiereCliente,
      tieneClienteId: !!String(this.form.get('cliente_id')?.value || '').trim(),
      formInvalid: this.form.invalid,
      tieneFecha: !!String(this.form.get('fecha')?.value || '').trim(),
      lineasCount: this.lineas.length,
      saldo: t.saldo,
      pagado: t.pagado,
    };
  }

  get accionBloqueoHint(): string {
    return buildAccionBloqueoHint(this.posBloqueoCtx());
  }

  get guardarBloqueoHint(): string {
    return buildGuardarBloqueoHint(this.posBloqueoCtx());
  }

  get cobrarBloqueoHint(): string {
    return buildCobrarBloqueoHint(this.posBloqueoCtx());
  }

  get inventarioHint(): string {
    return buildInventarioHint({
      soloLectura: this.soloLectura,
      mostrandoProducto: this.mostrandoProducto,
      lineas: this.lineas,
    });
  }

  get puedeGuardar(): boolean {
    return puedeGuardarPos({
      loading: this.loading,
      soloLectura: this.soloLectura,
      tieneFecha: !!String(this.form.get('fecha')?.value || '').trim(),
      modoMostrador: this.modoMostrador,
      formValid: this.form.valid,
    });
  }

  get puedeCobrar(): boolean {
    return puedeCobrarPos(this.puedeGuardar, this.totales.saldo);
  }

  get puedeIrACobrar(): boolean {
    return this.puedeCobrar;
  }

  get tieneDuenoOMostrador(): boolean {
    if (this.modoMostrador) return true;
    return !!String(this.form.get('cliente_id')?.value || '').trim();
  }

  get sheetTitulo(): string {
    return tituloPosSheet(this.sheetModo, this.sheetProducto, this.sheetLinea);
  }

  get sheetMontoPreview(): number {
    return montoPreviewPosSheet(this.sheetModo, this.sheetQty, this.sheetProducto, this.sheetLinea);
  }

  get puedeQuitarSheet(): boolean {
    return puedeQuitarLineaSheet(this.pagado, this.sheetLinea);
  }

  /** Filas presentacionales del sheet carrito (**082**). */
  get filasSheetCarrito(): PosSheetCarritoFila[] {
    return this.lineas.map((l) => {
      const partes = partesDescripcionLineaTicket(l.descripcion);
      return {
        linea: l,
        fotoUrl: this.fotoDeLinea(l),
        icono: this.iconoLinea(l),
        montoLabel: this.formatMoney(l.monto),
        cantidad: this.cantidadDe(l),
        puedeAjustar: this.puedeAjustarLinea(l),
        titulo: partes.titulo,
        meta: partes.meta,
      };
    });
  }

  /** Título + meta legibles en panel Ticket (pensión / descripciones con ·). */
  partesDescTicket(descripcion: string | null | undefined): { titulo: string; meta: string } {
    return partesDescripcionLineaTicket(descripcion);
  }

  /** Spec 147 — solo quien autoriza la caja da descuentos. */
  autorizaCaja = false;
  private readonly authProfile = inject(AuthProfileService);
  private readonly currentStaff = inject(CurrentStaffService);

  constructor(
    private fb: FormBuilder,
    private visitasService: VisitasService,
    private dialogRef: MatDialogRef<VisitaDialogComponent>,
    private errorMessages: ErrorMessagesService,
    private loadingService: LoadingService,
    private pacientesService: PacientesService,
    private baniosService: BaniosService,
    private pensionService: PensionService,
    private vacunasService: VacunasService,
    private historialesService: HistorialesService,
    private inventarioService: InventarioService,
    private serviciosClinica: ServiciosClinicaService,
    private defaultsBanioService: DefaultsBanioService,
    private plantillaCostoService: PlantillaCostoService,
    private cajaService: CajaService,
    private clientesService: ClientesService,
    private dialog: MatDialog,
    private router: Router,
    private clinicConfig: ClinicConfigService,
    @Inject(MAT_DIALOG_DATA)
    public data: {
      visita?: Visita;
      cliente_id?: string;
      cliente?: string;
      paciente_id?: string;
      paciente?: string;
      fecha?: string;
      ventaMostrador?: boolean;
      /** Spec 070 — salida inventario tipo venta → POS. */
      productoId?: string;
      productoCantidad?: number;
    }
  ) {
    this.form = this.fb.group({
      paciente: [''],
      paciente_id: [''],
      cliente: [''],
      cliente_id: ['', Validators.required],
      fecha: [hoyLocalIsoDate(), Validators.required],
      notas: [''],
      atendidoPorUid: [''],
      atendidoPorNombre: [''],
    });
    this.lineaForm = this.fb.group({
      descripcion: ['', [Validators.required, Validators.minLength(2)]],
      monto: [null, [Validators.required, Validators.min(0.01)]],
      categoria: ['consulta' as VisitaLineaCategoria, Validators.required],
    });
    this.productoForm = this.fb.group({
      producto_id: ['', Validators.required],
      producto_nombre: [''],
      cantidad: [1, [Validators.required, Validators.min(1)]],
    });
    this.cobroForm = this.fb.group({
      metodoPago: ['efectivo' as CajaMetodoPago, Validators.required],
      monto: [null, [Validators.required, Validators.min(0.01)]],
      mixto: [false],
      montoEfectivo: [0],
      montoTarjeta: [0],
      montoTransferencia: [0],
      recibidoEfectivo: [null as number | null],
    });
  }

  get descuentoTotal(): number {
    return totalDescuento(this.lineas);
  }

  precioNormal(l: VisitaLinea): number {
    return montoSinDescuento(l);
  }

  /** Con un pago ya hecho no se cambia el precio: primero habría que devolver. */
  get puedeDarDescuento(): boolean {
    return this.autorizaCaja && !this.soloLectura && !this.loading && this.lineas.length > 0 && this.pagado <= 0;
  }

  async abrirDescuento(): Promise<void> {
    if (!this.puedeDarDescuento) return;
    const [uid, nombre] = await Promise.all([this.currentStaff.getStaffId(), this.cajaService.nombreDeQuienOpera()]);
    const lineas = await firstValueFrom(
      this.dialog
        .open(DescuentoDialogComponent, {
          ...ADMIN_DIALOG_CONFIRM,
          data: { lineas: this.lineas, autor: { uid, nombre } },
        })
        .afterClosed()
    );
    if (!lineas) return;
    this.lineas = lineas;
    this.cobroForm.patchValue({ monto: this.totales.saldo, recibidoEfectivo: this.totales.saldo, mixto: false });
  }

  ngOnInit(): void {
    void this.authProfile.puedeAutorizarCaja().then((si) => (this.autorizaCaja = si));
    this.clinicConfig
      .nombreClinica$()
      .pipe(takeUntil(this.destroy$))
      .subscribe((nombre) => {
        this.clinicaNombre = nombre || CLINICA_NOMBRE_DEFAULT;
      });
    this.dialogRef.addPanelClass('admin-dialog-panel--pos');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      this.dialogRef.updateSize('100vw', '100vh');
    } else {
      this.dialogRef.updateSize('min(1120px, 98vw)', 'min(92vh, 900px)');
    }

    if (this.data?.visita?.id) {
      this.esEdicion = true;
      this.visitaId = this.data.visita.id;
      const v = this.data.visita;
      this.lineas = [...(v.lineas || [])];
      this.lineasCargadasIds = this.lineas.map((l) => l.id);
      this.pagado = Number(v.pagado) || 0;
      this.folioTicket = String(v.folio || '').trim();
      this.estadoLabel = VISITA_ESTADO_LABELS[v.estado] || v.estado;
      this.form.patchValue({
        cliente_id: v.cliente_id,
        cliente: v.cliente || '',
        paciente_id: v.paciente_id || '',
        paciente: v.paciente || '',
        fecha: v.fecha,
        notas: v.notas || '',
        atendidoPorUid: v.atendidoPorUid || '',
        atendidoPorNombre: v.atendidoPorNombre || '',
      });
      if (esVisitaMostrador(v)) {
        this.modoMostrador = true;
        this.form.get('cliente_id')?.clearValidators();
        this.form.get('cliente_id')?.updateValueAndValidity({ emitEvent: false });
      }
      if (v.estado === 'cerrada' || v.estado === 'cancelada') {
        this.soloLectura = true;
        this.form.disable();
        this.lineaForm.disable();
        this.productoForm.disable();
        this.cobroForm.disable();
      }
      if (v.paciente_id) {
        void this.cargarAlergias(v.paciente_id);
      }
      if (!esVisitaMostrador(v) && v.cliente_id) {
        void this.cargarTelefonoCliente(v.cliente_id);
      }
    } else {
      this.form.patchValue({
        cliente_id: this.data?.cliente_id || '',
        cliente: this.data?.cliente || '',
        paciente_id: this.data?.paciente_id || '',
        paciente: this.data?.paciente || '',
        fecha: this.data?.fecha || hoyLocalIsoDate(),
      });
      if (this.data?.paciente_id) {
        void this.cargarAlergias(this.data.paciente_id);
      }
      if (this.data?.cliente_id && !esClienteMostrador(this.data.cliente_id)) {
        void this.cargarTelefonoCliente(this.data.cliente_id);
      }
    }

    // Spec 065 — venta rápida por defecto: sin cliente el POS abre en productos (mostrador implícito).
    if (!this.esEdicion && (this.data?.ventaMostrador || !this.tieneDuenoOMostrador)) {
      this.activarVentaMostrador();
    }

    if (this.esEdicion) {
      this.pasoWizard = resolverPasoInicial({ esEdicion: true, soloLectura: this.soloLectura });
    } else {
      this.pasoWizard = resolverPasoInicial({ esEdicion: false, soloLectura: false });
    }

    this.form
      .get('cliente_id')
      ?.valueChanges.pipe(takeUntil(this.destroy$))
      .subscribe(() => void this.cargarPendientes());
    this.form
      .get('fecha')
      ?.valueChanges.pipe(takeUntil(this.destroy$))
      .subscribe(() => void this.cargarPendientes());
    this.form
      .get('paciente_id')
      ?.valueChanges.pipe(takeUntil(this.destroy$))
      .subscribe(() => void this.cargarPendientes());
    void this.cargarPendientes();
    this.cargarCatalogo();
    this.cargarServiciosClinica();
    void this.cargarTarifasBanioPos();
  }

  ngOnDestroy(): void {
    if (this.catalogoLoadingActivo) {
      this.catalogoLoadingActivo = false;
      this.loadingService.hide();
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  irPaso(paso: number): void {
    const dest = resolverDestinoPaso(paso, this.tieneDuenoOMostrador);
    if (!dest) return;
    if (dest.marcarTouched) {
      this.form.markAllAsTouched();
    }
    this.pasoWizard = dest.paso;
    this.cerrarSheet();
    if (dest.paso === 3) {
      this.cobroForm.patchValue({ monto: this.totales.saldo });
    }
  }

  siguientePaso(): void {
    this.irPaso(this.pasoWizard + 1);
  }

  atrasPaso(): void {
    this.irPaso(this.pasoWizard - 1);
  }

  irAInventarioProductos(): void {
    this.dialogRef.close(false);
    void this.router.navigate(['/admin/inventario/productos']);
  }

  irACobrar(): void {
    if (!this.puedeIrACobrar) return;
    const saldo = this.totales.saldo;
    if (!this.cobroForm.get('monto')?.value) {
      this.cobroForm.patchValue({ monto: saldo });
    }
    if (this.cobroForm.get('recibidoEfectivo')?.value == null) {
      this.cobroForm.patchValue({ recibidoEfectivo: this.montoEfectivoCobro || saldo });
    }
    this.irPaso(3);
  }

  elegirRiel(riel: PosRiel): void {
    if (puedeUsarRiel(riel, this.contextoRiel)) {
      this.rielHint = '';
      this.posTab = riel;
      if (riel !== 'petshop') {
        this.catalogSearch.setValue('');
      }
      return;
    }
    // Spec 065 — el servicio clínico pide dueño + mascota en ese momento y regresa al riel.
    this.pedirClientePara(riel);
  }

  /** Copy «te falta X» según el servicio que se quiso agregar. */
  mensajeRequiereClientePara(riel: PosRiel): string {
    return buildMensajeRequiereCliente(riel, {
      tieneClienteReal: this.tieneClienteReal,
      tienePaciente: this.tienePaciente,
      nombreDueno: this.form.get('cliente')?.value,
    });
  }

  /** Abre el bloque «¿Es cliente / trae mascota?» con la acción pendiente para reanudar el cobro. */
  pedirClientePara(riel: PosRiel): void {
    if (this.soloLectura) return;
    this.accionPendiente = { riel };
    if (this.modoMostrador) {
      this.vincularClienteReal();
    }
    this.mensajeRequiereCliente = this.mensajeRequiereClientePara(riel);
    this.rielHint = mensajeRielBloqueado(riel, this.contextoRiel);
    this.posTab = riel;
    this.cerrarSheet();
    this.pasoWizard = 1;
  }

  /** Abrir el bloque de cliente sin acción pendiente (chip «¿Es cliente?»). */
  abrirBloqueCliente(): void {
    if (this.soloLectura) return;
    this.mensajeRequiereCliente = '';
    if (this.modoMostrador) {
      this.vincularClienteReal();
    }
    this.cerrarSheet();
    this.pasoWizard = 1;
  }

  /** En servicio clínico la mascota es obligatoria; al ligar el ticket es opcional. */
  get pacienteRequeridoEnPicker(): boolean {
    return !!this.accionPendiente;
  }

  /** «Seguir sin cliente»: vuelve a mostrador y a la caja; descarta la acción clínica pendiente. */
  seguirSinCliente(): void {
    if (this.soloLectura) return;
    this.accionPendiente = null;
    this.mensajeRequiereCliente = '';
    this.rielHint = '';
    this.activarVentaMostrador();
    this.posTab = 'petshop';
    this.irPaso(2);
  }

  /** Cliente ya resuelto (con o sin mascota): volver a la caja; reanuda el riel si ya se puede. */
  continuarACaja(): void {
    if (!this.tieneDuenoOMostrador) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.accionPendiente && !puedeUsarRiel(this.accionPendiente.riel, this.contextoRiel)) {
      this.mensajeRequiereCliente = this.mensajeRequiereClientePara(this.accionPendiente.riel);
      return;
    }
    this.mensajeRequiereCliente = '';
    if (this.accionPendiente) {
      this.posTab = this.accionPendiente.riel;
      this.rielHint = '';
      this.accionPendiente = null;
    }
    this.irPaso(2);
  }

  private reanudarAccionPendiente(): void {
    if (!this.accionPendiente) return;
    const riel = this.accionPendiente.riel;
    if (!puedeUsarRiel(riel, this.contextoRiel)) {
      this.mensajeRequiereCliente = this.mensajeRequiereClientePara(riel);
      return;
    }
    this.accionPendiente = null;
    this.mensajeRequiereCliente = '';
    this.rielHint = '';
    this.posTab = riel;
    this.catalogSearch.setValue('');
    this.pasoWizard = 2;
    const cliente = String(this.form.get('cliente')?.value || '').trim();
    const paciente = String(this.form.get('paciente')?.value || '').trim();
    void Swal.fire({
      toast: true,
      icon: 'success',
      title: `${cliente} · ${paciente}`,
      text: riel === 'peluqueria' ? 'Listo. Ahora agrega el baño.' : 'Listo. Ahora agrega la consulta o el servicio.',
      timer: 2600,
      showConfirmButton: false,
      position: 'top',
    });
  }

  async nuevoBanioEnTicket(): Promise<void> {
    if (this.soloLectura || !puedeUsarRiel('peluqueria', this.contextoRiel)) {
      this.elegirRiel('peluqueria');
      return;
    }
    // Si hay nota pendiente del día, cobrar esa (lleva banioId) en vez de línea huérfana
    const pendientes = this.pendientesBanio || [];
    if (pendientes.length === 1) {
      this.incluirBanioPendiente(pendientes[0]);
      return;
    }
    if (pendientes.length > 1) {
      void Swal.fire({
        icon: 'info',
        title: 'Hay baños por cobrar',
        text: 'Toca la nota de peluquería pendiente para agregarla al ticket. Así no se vuelve a cobrar el mismo baño.',
        confirmButtonText: 'Entendido',
      });
      return;
    }
    const mascota = String(this.form.get('paciente')?.value || 'mascota').trim();
    this.recalcularPrecioBanioDefault();
    const monto = await promptMontoVisita('Nuevo baño', this.copyBanioAjustable, {
      sugerido: this.precioBanioDefault ?? undefined,
      forzarDialogo: true,
    });
    if (!(monto != null && monto > 0)) return;
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: `Baño · ${mascota}`,
        monto: roundMoney(monto),
        categoria: 'banio',
        cantidad: 1,
      },
    ];
  }

  /** Spec 107 — cotizar y agregar un domicilio suelto al ticket (necesita dueño). */
  async agregarDomicilioEnTicket(): Promise<void> {
    if (this.soloLectura) return;
    const clienteId = String(this.form.get('cliente_id')?.value || '').trim();
    if (!clienteId || this.modoMostrador || esClienteMostrador(clienteId)) {
      this.pedirClientePara(this.posTab);
      return;
    }
    let cliente: Cliente | null = null;
    try {
      cliente = await firstValueFrom(this.clientesService.getCliente(clienteId).pipe(take(1)));
    } catch {
      cliente = null;
    }
    const paciente = String(this.form.get('paciente')?.value || '').trim();
    const data: DomicilioDialogData = { cliente, paciente };
    const dom = await abrirDomicilioDialog(this.dialog, data);
    if (!dom) return;
    this.lineas = [...this.lineas, lineaDomicilio(nuevaLineaId(), dom, { paciente })];
  }

  elegirClienteClinica(): void {
    if (this.modoMostrador) {
      this.vincularClienteReal();
    }
  }

  ventaMostradorUnTap(): void {
    this.activarVentaMostrador();
    this.irPaso(2);
    this.posTab = 'petshop';
  }

  onClientePacienteSelected(sel: ClientePacienteSelection): void {
    if (sel.cliente_id && !esClienteMostrador(sel.cliente_id)) {
      this.modoMostrador = false;
      this.form.get('cliente_id')?.setValidators([Validators.required]);
      this.form.get('cliente_id')?.updateValueAndValidity({ emitEvent: false });
    }
    this.form.patchValue({
      cliente_id: sel.cliente_id || '',
      cliente: sel.cliente || '',
      paciente_id: sel.paciente_id || '',
      paciente: sel.paciente || '',
    });
    const fromSel = normalizeAlergias(sel.pacienteData);
    if (fromSel.length) {
      this.alergiasPaciente = fromSel;
    } else if (sel.paciente_id) {
      void this.cargarAlergias(sel.paciente_id);
    } else {
      this.alergiasPaciente = [];
    }
    this.tamanoPaciente = inferirTamanoBanio(
      sel.pacienteData as { tamano_perro?: string; tamano?: string } | undefined
    );
    this.recalcularPrecioBanioDefault();
    void this.cargarPendientes();

    // Spec 065 — teléfono para WhatsApp y reanudar el servicio clínico pendiente.
    const tel = String(sel.clienteData?.telefono || '').trim();
    if (tel) {
      this.telefonoCliente = tel;
    } else if (sel.cliente_id && !esClienteMostrador(sel.cliente_id)) {
      void this.cargarTelefonoCliente(sel.cliente_id);
    } else {
      this.telefonoCliente = '';
    }
    this.reanudarAccionPendiente();
  }

  /** Spec 065 — «Cliente nuevo» desde el picker: alta rápida, selección automática y ¿trae mascota? */
  async crearClienteRapido(prefill = ''): Promise<void> {
    if (this.soloLectura) return;
    const ref = this.dialog.open(ClienteDialogComponent, {
      ...ADMIN_DIALOG_DETAIL,
      autoFocus: '[cdkFocusInitial]',
      data: { modo: 'rapido', prefill },
    });
    const result = (await firstValueFrom(ref.afterClosed())) as (Cliente & { id?: string }) | undefined;
    if (!result) return;

    let cliente: Cliente;
    this.loadingService.show('Guardando cliente…');
    try {
      const id = await this.clientesService.guardarCliente({ ...result, id: '' });
      cliente = { ...result, id, activo: true };
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'guardar cliente'), 'error');
      return;
    } finally {
      this.loadingService.hide();
    }

    this.seleccionarClienteCreado(cliente);
    const nombre = getClienteNombreCompleto(cliente) || 'el cliente';
    const ask = await Swal.fire({
      icon: 'question',
      title: '¿Trae mascota?',
      text: `Puedes registrar la mascota de ${nombre} ahora o después.`,
      showCancelButton: true,
      confirmButtonText: 'Sí, registrar mascota',
      cancelButtonText: 'Ahora no',
    });
    if (ask.isConfirmed) {
      await this.crearMascotaRapida(cliente);
    }
  }

  /** Spec 065 — «Agregar mascota» para el dueño actual: alta rápida y selección automática. */
  async crearMascotaRapida(cliente?: Cliente | null): Promise<void> {
    if (this.soloLectura) return;
    const dueno: Cliente | null = cliente?.id
      ? cliente
      : this.tieneClienteReal
        ? {
            id: String(this.form.get('cliente_id')?.value || ''),
            nombre: String(this.form.get('cliente')?.value || ''),
            telefono: this.telefonoCliente,
          }
        : null;
    if (!dueno?.id) {
      Swal.fire('Falta el dueño', 'Primero elige o crea al dueño de la mascota.', 'info');
      return;
    }
    const ref = this.dialog.open(PacienteAdminDialogComponent, {
      ...ADMIN_DIALOG_DETAIL,
      autoFocus: '[cdkFocusInitial]',
      data: { modo: 'rapido', cliente: dueno },
    });
    const result = (await firstValueFrom(ref.afterClosed())) as Paciente | undefined;
    if (!result) return;

    this.loadingService.show('Guardando mascota…');
    try {
      const id = await this.pacientesService.crearPaciente(result);
      const paciente: Paciente = { ...result, id, activo: true };
      this.seleccionarPacienteCreado(paciente, dueno);
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'guardar paciente'), 'error');
    } finally {
      this.loadingService.hide();
    }
  }

  private seleccionarClienteCreado(cliente: Cliente): void {
    if (this.picker) {
      this.picker.seleccionarClienteExterno(cliente);
      return;
    }
    this.onClientePacienteSelected({
      cliente_id: String(cliente.id || ''),
      cliente: getClienteNombreCompleto(cliente),
      paciente_id: '',
      paciente: '',
      clienteData: cliente,
    });
  }

  private seleccionarPacienteCreado(paciente: Paciente, cliente: Cliente): void {
    if (this.picker) {
      this.picker.seleccionarPacienteExterno(paciente, cliente);
      return;
    }
    this.onClientePacienteSelected({
      cliente_id: String(cliente.id || ''),
      cliente: getClienteNombreCompleto(cliente) || String(cliente.nombre || ''),
      paciente_id: String(paciente.id || ''),
      paciente: String(paciente.nombre || ''),
      clienteData: cliente,
      pacienteData: paciente,
    });
  }

  private async cargarTelefonoCliente(clienteId: string): Promise<void> {
    try {
      const c = await firstValueFrom(this.clientesService.getCliente(clienteId).pipe(take(1)));
      this.telefonoCliente = String(c?.telefono || '').trim();
    } catch {
      this.telefonoCliente = '';
    }
  }

  /**
   * Spec 092 — PDF + WhatsApp.
   * Web Share con File si el navegador lo permite; si no, descarga PDF y abre wa.me (texto; sin adjunto nativo).
   */
  async enviarTicketWhatsApp(): Promise<void> {
    if (!this.puedeEnviarWhatsApp) return;
    if (!this.whatsappTelefonoValido && !this.telefonoWhatsApp?.trim()) {
      Swal.fire('Teléfono', 'Escribe un teléfono de 10 dígitos para enviar el ticket.', 'warning');
      return;
    }
    try {
      const r = await compartirTicketWhatsAppPdf(this.ticketWhatsAppInput(), this.telefonoWhatsApp);
      if (r.mode === 'download_wa') {
        void KatzenSwal.fire({
          toast: true,
          position: 'top',
          icon: 'info',
          title: 'PDF descargado',
          text: 'WhatsApp no adjunta el PDF solo: adjúntalo desde Descargas al chat.',
          timer: 4200,
          showConfirmButton: false,
        });
      } else if (r.mode === 'download_only') {
        void KatzenSwal.fire({
          toast: true,
          position: 'top',
          icon: 'warning',
          title: 'PDF listo',
          text: 'Revisa el teléfono (10 dígitos) para abrir WhatsApp, o comparte el PDF a mano.',
          timer: 4200,
          showConfirmButton: false,
        });
      }
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'enviar ticket WhatsApp'), 'error');
    }
  }

  /** Spec 092 — descarga PDF del ticket digital. */
  async descargarTicketPdf(): Promise<void> {
    if (!this.lineas.length) return;
    try {
      await descargarPdfTicket(this.ticketWhatsAppInput());
      void KatzenSwal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: 'PDF descargado',
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'descargar PDF ticket'), 'error');
    }
  }

  /** Spec 092 — impresión con HTML/CSS (impresora normal / «Guardar como PDF»). */
  imprimirDigital(): void {
    if (!this.lineas.length) return;
    imprimirTicketDigital(this.ticket80);
  }

  /** Spec 092 — diálogo post-cobro: PDF / imprimir / WhatsApp. */
  private async ofrecerAccionesPostCobro(): Promise<void> {
    const conWa = this.whatsappTelefonoValido;
    const result = await KatzenSwal.fire({
      icon: 'success',
      title: 'Venta cobrada',
      html: '¿Mandar, descargar o imprimir el ticket?<br><small>En WhatsApp Web el PDF se descarga y hay que adjuntarlo al chat. En móvil compatible se usa el compartido del sistema.</small>',
      showDenyButton: true,
      showCancelButton: true,
      showCloseButton: true,
      confirmButtonText: 'Descargar PDF',
      denyButtonText: 'Imprimir',
      cancelButtonText: conWa ? 'WhatsApp' : 'Cerrar',
      reverseButtons: true,
    });
    if (result.isConfirmed) {
      await this.descargarTicketPdf();
      return;
    }
    if (result.isDenied) {
      this.imprimirDigital();
      return;
    }
    if (result.dismiss === Swal.DismissReason.cancel && conWa) {
      await this.enviarTicketWhatsApp();
    }
  }

  activarVentaMostrador(): void {
    if (this.soloLectura) return;
    this.modoMostrador = true;
    this.form.patchValue({
      cliente_id: CLIENTE_MOSTRADOR_ID,
      cliente: CLIENTE_MOSTRADOR_NOMBRE,
      paciente_id: '',
      paciente: '',
    });
    this.form.get('cliente_id')?.clearValidators();
    this.form.get('cliente_id')?.updateValueAndValidity({ emitEvent: false });
    this.alergiasPaciente = [];
    this.tamanoPaciente = '';
    this.recalcularPrecioBanioDefault();
    this.pendientesBanio = [];
    this.pendientesClinicos = [];
    this.pendientesPension = [];
  }

  vincularClienteReal(): void {
    if (this.soloLectura) return;
    this.modoMostrador = false;
    this.form.patchValue({
      cliente_id: '',
      cliente: '',
      paciente_id: '',
      paciente: '',
    });
    this.form.get('cliente_id')?.setValidators([Validators.required]);
    this.form.get('cliente_id')?.updateValueAndValidity({ emitEvent: false });
  }

  cantidadDe(linea: VisitaLinea): number {
    return cantidadLinea(linea);
  }

  qtyEnCarrito(productoId: string | undefined): number {
    if (!productoId) return 0;
    return this.lineas.filter((l) => l.productoId === productoId).reduce((s, l) => s + cantidadLinea(l), 0);
  }

  qtyServicioEnCarrito(servicioId: string | undefined): number {
    if (!servicioId) return 0;
    return this.lineas.filter((l) => l.servicioClinicaId === servicioId).reduce((s, l) => s + cantidadLinea(l), 0);
  }

  esLineaProducto(linea: VisitaLinea): boolean {
    if (esIdProductoDemoPos(linea.productoId)) return false;
    if (linea.categoria !== 'venta_producto' || !linea.productoId) return false;
    const p = this.productosCatalogo.find((x) => x.id === linea.productoId);
    return productoDescuentaInventarioPos(p);
  }

  esProductoDemo(producto: Producto | null | undefined): boolean {
    return esProductoDemoPos(producto);
  }

  origenLineaHint(linea: VisitaLinea): string {
    return buildOrigenLineaHint(linea);
  }

  private aplicarSheetSnapshot(s: {
    abierta: boolean;
    modo: PosSheetModo;
    producto: Producto | null;
    linea: VisitaLinea | null;
    qty: number;
    scannerCodigo: string;
  }): void {
    this.sheetAbierta = s.abierta;
    this.sheetModo = s.modo;
    this.sheetProducto = s.producto;
    this.sheetLinea = s.linea;
    this.sheetQty = s.qty;
    this.scannerCodigo = s.scannerCodigo;
  }

  abrirSheetProducto(p: Producto): void {
    if (this.soloLectura || productoSinStock(p)) return;
    this.aplicarSheetSnapshot(buildAbrirSheetProducto(p));
  }

  abrirSheetLinea(l: VisitaLinea): void {
    if (this.soloLectura) return;
    this.aplicarSheetSnapshot(buildAbrirSheetLinea(l));
  }

  abrirSheetCarrito(): void {
    this.aplicarSheetSnapshot(buildAbrirSheetCarrito());
  }

  /** Spec 084 — desde carrito vacío: cierra sheet y vuelve al catálogo petshop. */
  irAAgregarProductoDesdeCarrito(): void {
    this.cerrarSheet();
    this.posTab = 'petshop';
  }

  abrirScanner(): void {
    if (this.soloLectura) return;
    this.posTab = 'petshop';
    this.aplicarSheetSnapshot(buildAbrirSheetScanner(String(this.catalogSearch.value || '')));
  }

  aplicarCodigoEscaneado(): void {
    const q = String(this.scannerCodigo || this.catalogSearch.value || '').trim();
    if (!q) return;
    this.catalogSearch.setValue(q);
    this.posTab = 'petshop';
    const exact = resolverProductoEscaneado(this.productosCatalogo, q);
    if (!exact) {
      this.cerrarSheet();
      return;
    }
    this.agregarProductoRapido(exact);
    this.catalogSearch.setValue('');
    this.cerrarSheet();
  }

  fotoDeProducto(p: Producto | null | undefined): string {
    return urlFotoProducto(p);
  }

  fotoDeLinea(linea: VisitaLinea): string {
    if (!linea.productoId) return '';
    const prod = this.productosCatalogo.find((p) => p.id === linea.productoId);
    return urlFotoProducto(prod);
  }

  iconoProducto(p: Producto | null | undefined): string {
    return iconoPlaceholderPos(kindPlaceholderProducto(p?.categoria));
  }

  iconoLinea(linea: VisitaLinea): string {
    return iconoPlaceholderPos(kindPlaceholderLinea(linea.categoria, !!linea.productoId));
  }

  iconoConsultaAtajo(): string {
    return iconoPlaceholderPos('consulta');
  }

  iconoServicioClinica(s: ServicioClinica): string {
    return iconoTipoServicioClinica(tipoEfectivoServicioClinica(s));
  }

  labelTipoServicio(s: ServicioClinica): string {
    return labelTipoServicioClinica(tipoEfectivoServicioClinica(s));
  }

  esServicioDomicilio(s: ServicioClinica): boolean {
    return servicioEsDomicilio(s);
  }

  lineaDeProducto(productoId: string | undefined): VisitaLinea | undefined {
    if (!productoId) return undefined;
    return this.lineas.find(
      (l) => l.productoId === productoId && l.categoria === 'venta_producto' && !l.movimientoInventarioId
    );
  }

  puedeAjustarProducto(p: Producto): boolean {
    const linea = this.lineaDeProducto(p.id);
    return !!linea && this.puedeAjustarLinea(linea);
  }

  tapProducto(p: Producto, event?: Event): void {
    this.agregarProductoRapido(p, event);
  }

  ajustarProductoEnCarrito(p: Producto, delta: number, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const linea = this.lineaDeProducto(p.id);
    if (!linea) {
      if (delta > 0) this.agregarProductoRapido(p);
      return;
    }
    this.ajustarLineaCarrito(linea, delta);
  }

  quitarProductoDelCarrito(p: Producto, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const linea = this.lineaDeProducto(p.id);
    if (linea && this.puedeAjustarLinea(linea)) {
      this.quitarLinea(linea.id);
    }
  }

  quitarLineaGrande(linea: VisitaLinea, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.pagado > 0) return;
    this.quitarLinea(linea.id);
  }

  puedeAjustarLinea(linea: VisitaLinea): boolean {
    return !this.soloLectura && this.pagado <= 0 && !linea.movimientoInventarioId;
  }

  ajustarLineaCarrito(linea: VisitaLinea, delta: number, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (!this.puedeAjustarLinea(linea)) {
      this.abrirSheetLinea(linea);
      return;
    }
    this.aplicarDeltaLinea(linea.id, delta);
  }

  cerrarSheet(): void {
    this.aplicarSheetSnapshot(cerrarPosSheet({ modo: this.sheetModo }));
  }

  sheetMas(): void {
    this.sheetQty = sheetQtyMas(this.sheetQty);
  }

  sheetMenos(): void {
    this.sheetQty = sheetQtyMenos(this.sheetQty);
  }

  confirmarSheet(): void {
    if (this.sheetModo === 'producto' && this.sheetProducto) {
      this.pushProducto(this.sheetProducto, this.sheetQty);
      this.cerrarSheet();
      return;
    }
    if (this.sheetModo === 'linea' && this.sheetLinea) {
      const delta = deltaCantidadConfirmSheet(this.sheetLinea, this.sheetQty);
      if (delta === 0) {
        this.cerrarSheet();
        return;
      }
      this.aplicarDeltaLinea(this.sheetLinea.id, delta);
      this.cerrarSheet();
    }
  }

  borrarSheet(): void {
    if (!this.sheetLinea || !this.puedeQuitarSheet) return;
    this.quitarLinea(this.sheetLinea.id);
    this.cerrarSheet();
  }

  agregarProductoRapido(p: Producto, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.pushProducto(p, 1);
  }

  async agregarConsultaAtajo(): Promise<void> {
    if (this.soloLectura) return;
    if (!puedeUsarRiel('consulta', this.contextoRiel)) {
      this.elegirRiel('consulta');
      return;
    }
    const pendientesConsulta = (this.pendientesClinicos || []).filter((p) => p.tipo === 'historial');
    if (pendientesConsulta.length === 1) {
      await this.incluirClinicoPendiente(pendientesConsulta[0]);
      return;
    }
    if (pendientesConsulta.length > 1) {
      void Swal.fire({
        icon: 'info',
        title: 'Hay consultas por cobrar',
        text: 'Toca la consulta pendiente para agregarla al ticket. Así no se cobra dos veces el mismo historial.',
        confirmButtonText: 'Entendido',
      });
      return;
    }
    const desdeCatalogo = this.serviciosCatalogo.find(
      (s) => s.tipo === 'consulta' && Number(s.precio_venta) > 0 && s.activo !== false
    );
    if (desdeCatalogo) {
      await this.tapServicioClinica(desdeCatalogo);
      return;
    }
    const decision = resolverAtajoConsulta(this.productosCatalogo);
    if (esDecisionPrecioInventario(decision) && decision.producto) {
      this.pushProducto(decision.producto, 1);
      return;
    }
    const monto = await promptMontoVisita('Consulta', '¿Cuánto se cobra por consulta?');
    if (!(monto != null && monto > 0)) return;
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: 'Consulta general',
        monto: roundMoney(monto),
        categoria: 'consulta',
        cantidad: 1,
      },
    ];
  }

  cobrarTodo(): void {
    const saldo = this.totales.saldo;
    if (this.cobroForm.get('mixto')?.value) {
      this.cobroForm.patchValue({
        montoEfectivo: saldo,
        montoTarjeta: 0,
        montoTransferencia: 0,
        monto: saldo,
      });
      return;
    }
    this.cobroForm.patchValue({ monto: saldo, recibidoEfectivo: saldo });
  }

  togglePagoMixto(): void {
    const on = !this.cobroForm.get('mixto')?.value;
    this.cobroForm.patchValue({
      mixto: on,
      montoEfectivo: on ? this.totales.saldo : 0,
      montoTarjeta: 0,
      montoTransferencia: 0,
    });
  }

  puedeDevolver(linea: { id?: string; descripcion?: string; fueDevuelto?: boolean; monto?: number }): boolean {
    return this.soloLectura && !!this.visitaId && puedeDevolverLinea(linea as Pick<VisitaLinea, 'monto'>);
  }

  formatMoney(n: number): string {
    return formatMoneyMx(n, 2);
  }

  cancelar(): void {
    this.dialogRef.close(this.resultadoCobro ?? false);
  }

  incluirBanioPendiente(p: BanioPendienteTicket): void {
    if (this.soloLectura || banioYaEnLineas(this.lineas, p.id)) return;
    const monto = Number(p.precio_total) || 0;
    if (!(monto > 0)) {
      this.recalcularPrecioBanioDefault();
      void promptMontoVisita('Monto del baño', this.copyBanioAjustable, {
        sugerido: this.precioBanioDefault ?? undefined,
        forzarDialogo: true,
      }).then((asked) => {
        if (!(asked != null && asked > 0)) return;
        this.pushLineaBanio(p, asked);
      });
      return;
    }
    this.pushLineaBanio(p, monto);
  }

  async incluirPensionPendiente(p: PensionPendienteTicket): Promise<void> {
    if (this.soloLectura || pensionYaEnLineas(this.lineas, p.id)) return;
    let monto = Number(p.precio_total) || Number(p.precio_dia) || 0;
    if (!(monto > 0)) {
      const asked = await promptMontoVisita('Monto de pensión', p.descripcion || 'Estancia de hospedaje', {
        sugerido: undefined,
        forzarDialogo: true,
      });
      if (!(asked != null && asked > 0)) return;
      monto = asked;
    }
    this.pushLineaPension(p, monto);
  }

  async incluirClinicoPendiente(p: ClinicoPendienteTicket): Promise<void> {
    if (this.soloLectura || clinicoYaEnLineas(this.lineas, p)) return;
    let monto = Number(p.montoSugerido) || 0;
    if (!(monto > 0)) {
      const defaultConsulta =
        p.tipo === 'historial'
          ? Number(
              this.serviciosCatalogo.find(
                (s) => s.tipo === 'consulta' && Number(s.precio_venta) > 0 && s.activo !== false
              )?.precio_venta
            ) || 0
          : 0;
      const asked = await promptMontoVisita(
        p.tipo === 'vacuna' ? 'Monto de la vacuna' : 'Monto de la consulta',
        p.detalle || p.titulo,
        { sugerido: defaultConsulta || undefined, forzarDialogo: true }
      );
      if (!(asked != null && asked > 0)) return;
      monto = asked;
    }
    this.pushLineaClinico(p, monto);
  }

  verNotaBanioPendiente(p: BanioPendienteTicket, event?: Event): void {
    event?.stopPropagation();
    const nota = String(p.observaciones || '').trim();
    if (!nota) return;
    void Swal.fire({
      icon: 'info',
      title: 'Nota de peluquería',
      html: `<p style="text-align:left;white-space:pre-wrap">${nota.replace(/</g, '&lt;')}</p>
        <p style="text-align:left;margin-top:12px;color:#4b5563">Si hace falta, agrega medicamento o producto al ticket (riel Petshop).</p>`,
      confirmButtonText: 'Entendido',
    });
  }

  quitarLinea(id: string): void {
    if (this.pagado > 0) return;
    this.lineas = this.lineas.filter((l) => l.id !== id);
    void this.cargarPendientes();
  }

  async guardar(): Promise<void> {
    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      const { visitaId } = await ejecutarFlujoGuardar({ persistir: () => this.persistir() });
      this.dialogRef.close({ visitaId, saved: true });
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, CTX_ERROR_GUARDAR_VISITA), 'error');
    } finally {
      this.loading = false;
      this.loadingService.hide();
    }
  }

  async confirmarCobro(): Promise<void> {
    const t = this.totales;
    const pre = validarPrecondicionesCobro({
      soloLectura: this.soloLectura,
      puedeCobrar: this.puedeCobrar,
      lineasCount: this.lineas.length,
      saldo: t.saldo,
      mixto: !!this.cobroForm.get('mixto')?.value,
      metodoPago: this.cobroForm.get('metodoPago')?.value || 'efectivo',
      monto: Number(this.cobroForm.get('monto')?.value) || 0,
      montoEfectivo: Number(this.cobroForm.get('montoEfectivo')?.value) || 0,
      montoTarjeta: Number(this.cobroForm.get('montoTarjeta')?.value) || 0,
      montoTransferencia: Number(this.cobroForm.get('montoTransferencia')?.value) || 0,
      incluyeEfectivo: this.incluyeEfectivo,
      cambioEfectivoOk: this.cambioEfectivo.ok,
      cambioEfectivoError: !this.cambioEfectivo.ok ? this.cambioEfectivo.error : undefined,
    });
    if (pre.ok === false) {
      if (pre.markCobroTouched) this.cobroForm.markAllAsTouched();
      if (pre.alert) Swal.fire(pre.alert.title, pre.alert.text, pre.alert.icon);
      return;
    }

    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.charging);
    let cobroOk = false;
    try {
      const raw = this.form.getRawValue();
      const flujo = await ejecutarFlujoCobro(
        {
          partes: pre.partes,
          montoPago: pre.montoPago,
          saldoAntes: t.saldo,
          lineas: this.lineas,
          fecha: raw.fecha,
          fechaPago: hoyLocalIsoDate(),
          cliente: String(raw.cliente || ''),
          clienteId: String(raw.cliente_id || ''),
          modoMostrador: this.modoMostrador,
        },
        {
          persistir: () => this.persistir(),
          getVisita: (id) => this.visitasService.getVisita(id),
          crearMovimiento: (data) => this.cajaService.crearMovimiento(data),
          actualizarVisita: (id, patch) => this.visitasService.actualizarVisita(id, patch),
          asignarFolioSiFalta: (id) => this.visitasService.asignarFolioSiFalta(id),
          registrarCobro: (id, movimientos) => this.visitasService.registrarCobro(id, movimientos),
        }
      );
      const recibido = Number(this.cobroForm.get('recibidoEfectivo')?.value) || this.montoEfectivoCobro;
      const estado = construirEstadoPostCobro({
        visitaId: flujo.visitaId,
        folio: flujo.folio,
        saldoAntes: flujo.saldoAntes,
        montoPago: flujo.montoPago,
        partes: flujo.partes,
        pagadoAcc: flujo.pagadoAcc,
        incluyeEfectivo: this.incluyeEfectivo,
        recibidoEfectivo: Number.isFinite(recibido) ? recibido : null,
        montoEfectivoCobro: this.montoEfectivoCobro,
        cambioEfectivo: this.cambioEfectivo.ok ? this.cambioEfectivo.cambio : 0,
        telefonoCliente: this.telefonoCliente || '',
      });
      // Spec 065 — el diálogo se queda abierto para imprimir / enviar por WhatsApp; se cierra con «Cerrar».
      this.folioTicket = estado.folioTicket;
      this.ultimoRecibido = estado.ultimoRecibido;
      this.ultimoCambio = estado.ultimoCambio;
      this.pagado = estado.pagado;
      this.resultadoCobro = estado.resultadoCobro;
      this.ultimoPago = estado.ultimoPago;
      this.telefonoWhatsApp = estado.telefonoWhatsApp;
      this.estadoLabel = VISITA_ESTADO_LABELS[this.totales.estado] || this.estadoLabel;
      if (estado.deshabilitarForms) {
        this.soloLectura = true;
        this.form.disable({ emitEvent: false });
        this.lineaForm.disable({ emitEvent: false });
        this.productoForm.disable({ emitEvent: false });
        this.cobroForm.disable({ emitEvent: false });
      } else if (estado.patchCobroParcial) {
        this.cobroForm.patchValue(estado.patchCobroParcial);
      }
      this.pasoWizard = estado.pasoWizard;
      if (estado.cerrarSheet) this.cerrarSheet();
      cobroOk = true;
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, CTX_ERROR_COBRAR_VISITA), 'error');
    } finally {
      // Spec 005/092 — hide ANTES del Swal PDF/WhatsApp. Si share/PDF no resuelve, no dejar «Cobrando…».
      this.loading = false;
      this.loadingService.hide();
    }
    // Spec 092 — post-cobro fuera del loading (cobro ya persistido).
    if (cobroOk) {
      await this.ofrecerAccionesPostCobro();
    }
  }

  async devolverLinea(linea: {
    id: string;
    descripcion: string;
    fueDevuelto?: boolean;
    monto?: number;
  }): Promise<void> {
    if (!this.visitaId || !this.puedeDevolver(linea)) {
      return;
    }
    const ask = await Swal.fire({
      icon: 'question',
      title: '¿Devolver esta línea?',
      text: `${linea.descripcion}. Se reintegra stock si era producto y se registra un egreso en caja.`,
      showCancelButton: true,
      confirmButtonText: 'Devolver',
      cancelButtonText: 'Cancelar',
    });
    if (!ask.isConfirmed) {
      return;
    }
    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      await this.visitasService.devolverLineas(this.visitaId, [linea.id]);
      const v = await this.visitasService.getVisita(this.visitaId);
      if (v) {
        this.lineas = [...(v.lineas || [])];
        this.lineasCargadasIds = this.lineas.map((l) => l.id);
        this.pagado = Number(v.pagado) || 0;
        this.estadoLabel = VISITA_ESTADO_LABELS[v.estado] || v.estado;
      }
      Swal.fire({ icon: 'success', title: 'Devolución registrada', timer: 1800, showConfirmButton: false });
    } catch (error) {
      Swal.fire('Error', this.errorMessages.getUserMessage(error, 'devolver visita'), 'error');
    } finally {
      this.loading = false;
      this.loadingService.hide();
    }
  }

  /** Spec 071 — ticket térmico 80 mm (impresora de rollo). */
  imprimirTermico80(): void {
    document.body.classList.add('visita-printing');
    const cleanup = () => {
      document.body.classList.remove('visita-printing');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  }

  /** Alias legacy: impresión digital presentable (092). */
  imprimir(): void {
    this.imprimirDigital();
  }

  async tapServicioClinica(s: ServicioClinica, event?: Event): Promise<void> {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.soloLectura || !s?.id) return;
    if (!puedeUsarRiel('consulta', this.contextoRiel)) {
      this.elegirRiel('consulta');
      return;
    }
    const decision = resolverLineaServicioClinica(s);
    if ('error' in decision) return;
    let monto = 0;
    if (decision.pedirMonto) {
      const asked = await promptMontoVisita(s.nombre, '¿Cuánto se cobra por este servicio?');
      if (!(asked != null && asked > 0)) return;
      monto = asked;
    } else if (esDecisionPrecioServicio(decision)) {
      monto = decision.monto;
    }
    if (!(monto > 0)) return;
    const existente = this.lineas.find((l) => l.servicioClinicaId === s.id && !l.movimientoInventarioId);
    if (existente) {
      this.aplicarDeltaLinea(existente.id, 1);
      return;
    }
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: s.nombre,
        monto: roundMoney(monto),
        categoria: categoriaLineaDesdeServicioClinica(s),
        cantidad: 1,
        servicioClinicaId: s.id,
        ...snapshotEconomiaLinea({
          precioVenta: monto,
          costo: s.precio_costo,
          aplicaIva: s.aplicaIva === true,
          tasaIva: s.tasaIva,
          cantidad: 1,
        }),
      },
    ];
  }

  ajustarServicioEnCarrito(s: ServicioClinica, delta: number, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const linea = this.lineas.find((l) => l.servicioClinicaId === s.id);
    if (!linea || this.pagado > 0) return;
    this.aplicarDeltaLinea(linea.id, delta);
  }

  quitarServicioDelCarrito(s: ServicioClinica, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const linea = this.lineas.find((l) => l.servicioClinicaId === s.id);
    if (!linea) return;
    this.quitarLinea(linea.id);
  }

  private cargarServiciosClinica(): void {
    this.serviciosClinica
      .getServicios()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (rows) => {
          this.serviciosCatalogo = (rows || []).filter((s) => s && s.activo !== false);
        },
        error: () => {
          this.serviciosCatalogo = [];
        },
      });
  }

  /** Lectura de catálogo. El POS no crea/edita/borra productos. Demo solo con flag. */
  private cargarCatalogo(): void {
    this.muestraCatalogoDemo = debeMostrarCatalogoDemoPos(environment);
    this.cargandoCatalogo = true;
    this.catalogoLoadingActivo = true;
    this.loadingService.show(LOADING_MESSAGES.loadingCatalog);
    const cerrarOverlay = (): void => {
      if (!this.catalogoLoadingActivo) return;
      this.catalogoLoadingActivo = false;
      this.loadingService.hide();
    };
    this.inventarioService
      .getProductos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (rows) => {
          const rtdb = (rows || []).filter((p) => p && p.activo !== false && !p.falta_precio);
          this.productosCatalogo = mezclarCatalogoPos(rtdb, MOCK_PRODUCTOS_POS, this.muestraCatalogoDemo);
          this.recalcularPrecioBanioDefault();
          this.cargandoCatalogo = false;
          cerrarOverlay();
          this.aplicarProductoPrecargado();
        },
        error: () => {
          this.productosCatalogo = mezclarCatalogoPos([], MOCK_PRODUCTOS_POS, this.muestraCatalogoDemo);
          this.recalcularPrecioBanioDefault();
          this.cargandoCatalogo = false;
          cerrarOverlay();
          this.aplicarProductoPrecargado();
        },
      });
  }

  private aplicarProductoPrecargado(): void {
    const pid = String(this.data?.productoId || '').trim();
    if (!pid || this.soloLectura) return;
    if (this.lineas.some((l) => l.productoId === pid && l.categoria === 'venta_producto')) return;
    const p = this.productosCatalogo.find((row) => row.id === pid);
    if (!p) return;
    this.pushProducto(p, Math.max(1, Number(this.data?.productoCantidad) || 1));
  }

  private pushProducto(p: Producto, qty: number): void {
    if (this.soloLectura || !p?.id) return;
    const cantidad = Math.max(1, Number(qty) || 1);
    const ya = this.qtyEnCarrito(p.id);
    if (productoEsKit(p)) {
      const otras = this.lineas.filter((l) => l.productoId !== p.id);
      const reserved = stockReservadoEnCarrito(otras, this.productosCatalogo);
      const kit = resolverVentaKit(p, ya + cantidad, this.productosCatalogo, reserved);
      if (!kit.ok) {
        const titulo = kit.motivo === 'sin_bom' ? MENSAJE_KIT_SIN_BOM : 'No se puede vender el paquete';
        Swal.fire(titulo, kit.mensaje, 'warning');
        return;
      }
    } else if (productoDescuentaInventarioPos(p)) {
      const stock = Number(p.stock_actual) || 0;
      if (stock < ya + cantidad) {
        Swal.fire('Sin stock suficiente', `"${p.nombre}" tiene ${stock} ${p.unidad_medida}.`, 'warning');
        return;
      }
    }
    const unit = Number(p.precio_venta) || 0;
    if (!(unit > 0)) {
      Swal.fire('Sin precio', 'Este producto no tiene precio de venta. Edítalo en Inventario.', 'warning');
      return;
    }
    const existente = this.lineas.find(
      (l) => l.productoId === p.id && l.categoria === 'venta_producto' && !l.movimientoInventarioId
    );
    if (existente) {
      this.aplicarDeltaLinea(existente.id, cantidad);
      return;
    }
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: `${p.nombre} × ${cantidad}`,
        monto: roundMoney(unit * cantidad),
        categoria: 'venta_producto',
        productoId: p.id,
        cantidad,
        ...snapshotEconomiaLinea({
          precioVenta: unit,
          costo: p.precio_compra,
          aplicaIva: !!p.iva_aplicable,
          tasaIva: p.tasa_iva,
          cantidad,
        }),
      },
    ];
    if (productoStockBajo(p)) {
      void Swal.fire({
        toast: true,
        icon: 'info',
        title: 'Stock bajo',
        text: `"${p.nombre}" está por debajo del mínimo (${p.stock_minimo}). El precio viene del inventario.`,
        timer: 2400,
        showConfirmButton: false,
        position: 'top',
      });
    }
  }

  private aplicarDeltaLinea(id: string, delta: number): void {
    if (this.pagado > 0) return;
    const actual = this.lineas.find((l) => l.id === id);
    if (!actual || actual.movimientoInventarioId) return;
    if (delta > 0 && actual.productoId) {
      const p = this.productosCatalogo.find((x) => x.id === actual.productoId);
      if (p) {
        const nextQty = (Number(actual.cantidad) || 1) + delta;
        if (productoEsKit(p)) {
          const otras = this.lineas.filter((l) => l.id !== id);
          const reserved = stockReservadoEnCarrito(otras, this.productosCatalogo);
          const kit = resolverVentaKit(p, nextQty, this.productosCatalogo, reserved);
          if (!kit.ok) {
            Swal.fire(
              kit.motivo === 'sin_bom' ? MENSAJE_KIT_SIN_BOM : 'No se puede vender el paquete',
              kit.mensaje,
              'warning'
            );
            return;
          }
        } else if (productoDescuentaInventarioPos(p) && (Number(p.stock_actual) || 0) < nextQty) {
          Swal.fire('Sin stock suficiente', `"${p.nombre}" tiene ${p.stock_actual} ${p.unidad_medida}.`, 'warning');
          return;
        }
      }
    }
    const next = ajustarCantidadLinea(actual, delta);
    if (!next) {
      this.quitarLinea(id);
      return;
    }
    this.lineas = this.lineas.map((l) => (l.id === id ? next : l));
  }

  private async cargarAlergias(pacienteId: string): Promise<void> {
    try {
      const p = await firstValueFrom(this.pacientesService.getPaciente(pacienteId).pipe(take(1)));
      this.alergiasPaciente = normalizeAlergias(p);
      this.tamanoPaciente = inferirTamanoBanio(p as { tamano_perro?: string; tamano?: string });
      this.recalcularPrecioBanioDefault();
    } catch {
      this.alergiasPaciente = [];
      this.tamanoPaciente = '';
    }
  }

  private async cargarPendientes(): Promise<void> {
    if (this.soloLectura) {
      this.pendientesBanio = [];
      this.pendientesClinicos = [];
      this.pendientesPension = [];
      return;
    }
    const clienteId = String(this.form.get('cliente_id')?.value || '').trim();
    const fecha = String(this.form.get('fecha')?.value || '')
      .trim()
      .slice(0, 10);
    if (!clienteId || !fecha) {
      this.pendientesBanio = [];
      this.pendientesClinicos = [];
      this.pendientesPension = [];
      return;
    }
    const pacienteId = String(this.form.get('paciente_id')?.value || '').trim() || undefined;
    try {
      const banios = await firstValueFrom(this.baniosService.getBanios().pipe(take(1)));
      this.pendientesBanio = filtrarBaniosPendientesTicket(banios || [], {
        clienteId,
        fecha,
        pacienteId,
      }).filter((p) => !banioYaEnLineas(this.lineas, p.id));
    } catch {
      this.pendientesBanio = [];
    }
    try {
      const pensiones = await firstValueFrom(this.pensionService.getEstancias().pipe(take(1)));
      this.pendientesPension = filtrarPensionesPendientesTicket(pensiones || [], {
        clienteId,
        pacienteId,
      }).filter((p) => !pensionYaEnLineas(this.lineas, p.id));
    } catch {
      this.pendientesPension = [];
    }
    try {
      const [vacunas, historiales, pacientes] = await Promise.all([
        firstValueFrom(this.vacunasService.getVacunas().pipe(take(1))).catch(() => [] as unknown[]),
        firstValueFrom(this.historialesService.getHistoriales().pipe(take(1))).catch(() => [] as unknown[]),
        firstValueFrom(this.pacientesService.getPacientes().pipe(take(1))).catch(
          () => [] as { id?: string; idCliente?: string; nombre?: string }[]
        ),
      ]);
      const clientesPorPaciente: Record<string, string> = {};
      const nombresPaciente: Record<string, string> = {};
      for (const p of pacientes || []) {
        const id = String(p.id || '').trim();
        if (!id) continue;
        const dueño = String(
          (p as { idCliente?: string; cliente_id?: string }).idCliente ||
            (p as { cliente_id?: string }).cliente_id ||
            ''
        ).trim();
        if (dueño) clientesPorPaciente[id] = dueño;
        if (p.nombre) nombresPaciente[id] = String(p.nombre);
      }
      const vacPend = filtrarVacunasPendientesTicket(vacunas || [], {
        clienteId,
        fecha,
        pacienteId,
        clientesPorPaciente,
        nombresPaciente,
      });
      const histPend = filtrarHistorialesPendientesTicket(historiales || [], {
        clienteId,
        fecha,
        pacienteId,
        clientesPorPaciente,
      });
      this.pendientesClinicos = [...vacPend, ...histPend].filter((p) => !clinicoYaEnLineas(this.lineas, p));
    } catch {
      this.pendientesClinicos = [];
    }
  }

  private recalcularPrecioBanioDefault(): void {
    this.precioBanioDefault = resolverPrecioBanioPos({
      tamano: this.tamanoPaciente || 'mediano',
      defaults: this.defaultsBanio,
      plantillas: this.plantillasCosto,
      tiposServicio: this.tiposServicio,
      productosPeluqueria: this.productosPeluqueria,
      catalogoInventario: this.productosCatalogo,
    }).precio;
  }

  /** Lectura de tarifas 022 / plantillas / peluquería. El POS no escribe maestros. */
  private async cargarTarifasBanioPos(): Promise<void> {
    try {
      const [defaults, plantillas, tipos, peluqueria] = await Promise.all([
        this.defaultsBanioService.getDefaultsOnce().catch(() => emptyDefaultsBanio()),
        firstValueFrom(this.plantillaCostoService.getPlantillas().pipe(take(1))).catch(() => [] as PlantillaCosto[]),
        firstValueFrom(this.baniosService.getTiposServicios().pipe(take(1))).catch(() => [] as TipoServicio[]),
        firstValueFrom(this.baniosService.getProductos().pipe(take(1))).catch(() => [] as ProductoPeluqueria[]),
      ]);
      this.defaultsBanio = defaults || emptyDefaultsBanio();
      this.plantillasCosto = plantillas || [];
      this.tiposServicio = tipos || [];
      this.productosPeluqueria = peluqueria || [];
    } catch {
      this.defaultsBanio = emptyDefaultsBanio();
    }
    this.recalcularPrecioBanioDefault();
  }

  private pushLineaBanio(p: BanioPendienteTicket, monto: number): void {
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: descripcionLineaBanio(p),
        monto: roundMoney(monto),
        categoria: p.categoria,
        banioId: p.id,
        cantidad: 1,
        ...snapshotEconomiaLinea({
          precioVenta: monto,
          costo: p.costoEstimado,
          aplicaIva: false,
          cantidad: 1,
        }),
      },
    ];
    // Spec 107 — baño a domicilio: su línea «Domicilio» aparte (una vez).
    const origenDom = { tipo: 'banio' as const, id: p.id };
    if (p.domicilio && !domicilioYaEnLineas(this.lineas, origenDom)) {
      this.lineas = [
        ...this.lineas,
        lineaDomicilio(nuevaLineaId(), p.domicilio, { paciente: p.paciente, origen: origenDom }),
      ];
    }
    this.pendientesBanio = this.pendientesBanio.filter((x) => x.id !== p.id);
    const nota = String(p.observaciones || '').trim();
    if (nota) {
      void Swal.fire({
        icon: 'info',
        title: 'Baño agregado · hay nota',
        html: `<p style="text-align:left;white-space:pre-wrap">${nota.replace(/</g, '&lt;')}</p>
          <p style="text-align:left;margin-top:12px">Revisa si el cliente necesita <strong>medicamento u otro producto</strong> y agrégalo al ticket antes de cobrar.</p>`,
        confirmButtonText: 'Seguir en el ticket',
      });
    }
  }

  private pushLineaPension(p: PensionPendienteTicket, monto: number): void {
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: p.descripcion,
        monto: roundMoney(monto),
        categoria: 'pension',
        pensionId: p.id,
        cantidad: 1,
        ...snapshotEconomiaLinea({
          precioVenta: monto,
          costo: p.costoEstimado,
          aplicaIva: false,
          cantidad: 1,
        }),
      },
    ];
    this.pendientesPension = this.pendientesPension.filter((x) => x.id !== p.id);
  }

  private pushLineaClinico(p: ClinicoPendienteTicket, monto: number): void {
    const categoria = p.tipo === 'vacuna' ? ('vacuna' as const) : ('consulta' as const);
    this.lineas = [
      ...this.lineas,
      {
        id: nuevaLineaId(),
        descripcion: descripcionLineaClinico(p),
        monto: roundMoney(monto),
        categoria,
        cantidad: 1,
        vacunaId: p.tipo === 'vacuna' ? p.id : undefined,
        historialId: p.tipo === 'historial' ? p.id : undefined,
        citaId: p.tipo === 'cita' ? p.id : undefined,
        ...snapshotEconomiaLinea({
          precioVenta: monto,
          aplicaIva: false,
          cantidad: 1,
        }),
      },
    ];
    this.pendientesClinicos = this.pendientesClinicos.filter((x) => !(x.tipo === p.tipo && x.id === p.id));
  }

  private async persistir(): Promise<string> {
    const raw = this.form.getRawValue();
    await this.cargarPendientes();
    const lineasConBanio = vincularBaniosHuerfanosEnLineas(this.lineas, this.pendientesBanio);
    const lineasConClinicos = vincularClinicosHuerfanosEnLineas(lineasConBanio, this.pendientesClinicos);
    this.lineas = lineasConClinicos;
    const result = await ejecutarPersistirVisita(
      {
        soloLectura: this.soloLectura,
        modoMostrador: this.modoMostrador,
        visitaId: this.visitaId,
        lineas: lineasConClinicos,
        productosCatalogo: this.productosCatalogo,
        form: raw,
        pagado: this.pagado,
        lineasCargadasIds: this.lineasCargadasIds,
      },
      {
        buscarVisitaAbiertaDelDia: (clienteId, fecha) =>
          this.visitasService.buscarVisitaAbiertaDelDia(clienteId, fecha),
        confirmarUsarTicketExistente: async (existente, clienteNombre) => {
          const conf = await Swal.fire({
            icon: 'question',
            title: 'Ya hay un ticket abierto',
            html: `Cliente <strong>${existente.cliente || clienteNombre}</strong> · ${existente.fecha}<br/>Saldo ${this.formatMoney(existente.saldo)}. ¿Usar ese ticket en lugar de crear otro?`,
            showCancelButton: true,
            confirmButtonText: 'Usar ticket existente',
            cancelButtonText: 'Crear otro',
          });
          return conf.isConfirmed;
        },
        actualizarVisita: (id, patch) => this.visitasService.actualizarVisita(id, patch),
        crearVisita: (data) => this.visitasService.crearVisita(data),
        vincularOrigenesDesdeLineas: (id, lineas) => this.visitasService.vincularOrigenesDesdeLineas(id, lineas),
        getLineasActuales: async (id) => (await this.visitasService.getVisita(id))?.lineas || [],
        revertirSalida: (productoId, cantidad, nota) =>
          this.inventarioService.registrarEntrada(
            productoId,
            cantidad,
            0,
            'Reverso de venta no guardada',
            undefined,
            nota
          ),
        registrarSalida: (productoId, cantidad, motivo, pacienteId, historialId, ventaId, observaciones, visitaId) =>
          this.inventarioService.registrarSalida(
            productoId,
            cantidad,
            motivo,
            pacienteId,
            historialId,
            ventaId,
            observaciones,
            visitaId
          ),
      }
    );
    this.visitaId = result.visitaId;
    this.esEdicion = result.esEdicion;
    this.lineas = result.lineas;
    this.lineasCargadasIds = this.lineas.map((l) => l.id);
    if (result.adoptadoTicketExistente) {
      this.pagado = result.pagado;
      if (result.estadoLabel) {
        this.estadoLabel = result.estadoLabel;
      }
    }
    await this.cargarPendientes();
    return result.visitaId;
  }
}
