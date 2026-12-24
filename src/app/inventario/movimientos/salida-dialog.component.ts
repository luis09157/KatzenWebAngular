import { Component, Inject, OnDestroy, OnInit, Optional, ViewEncapsulation } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { Producto } from '../../shared/inventario.models';
import { Observable, Subject } from 'rxjs';
import { map, startWith, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { AvisosService } from '../../core/avisos/avisos.service';
import { minimoCantidad, nombreUnidad, pasoCantidad, redondearCantidad, textoExistencia } from '../inventario-unidades.util';
import { ErrorMessagesService } from '../../core/error-messages.service';
import { LoggerService } from '../../core/logger.service';
import { LoadingService, LOADING_MESSAGES } from '../../core/loading.service';
import { ADMIN_DIALOG_FORM } from '../../core/config/admin-ui.config';
import { VisitasService } from '../../visitas/visitas.service';
import { VisitaDialogComponent } from '../../visitas/visita-dialog.component';
import { promptMontoVisita } from '../../visitas/visita-atalho.util';
import { ClientesService } from '../../clientes/clientes.service';
import { Cliente } from '../../core/models';
import { desglosarPrecioIvaIncluido, resolverTasaIva } from '../../core/utils/precio-margen.util';
import { PacientesService } from '../../pacientes/pacientes.service';
import { normalizeAlergias } from '../../shared/alergias/alergias.util';
import { ProductoSelection } from '../../shared/admin/producto-picker.models';
import { AuthProfileService } from '../../core/services/auth-profile.service';

/** Prefill opcional al abrir desde historial / pensión / vacunas (spec 022). */
export interface SalidaDialogData {
  historialId?: string;
  pacienteId?: string;
  pacienteNombre?: string;
  motivoDefault?: string;
  /** Oculta checkbox venta→caja (consumo clínico). */
  hideRegistrarEnCaja?: boolean;
  /** Prefill producto (ej. comida pensión). */
  productoId?: string;
  cantidad?: number;
  observaciones?: string;
  titulo?: string;
  subtitulo?: string;
  /** Spec 042 — cliente para ticket (opcional si hay paciente). */
  cliente_id?: string;
  clienteNombre?: string;
}

@Component({
  selector: 'app-salida-dialog',
  templateUrl: './salida-dialog.component.html',
  styleUrls: ['./salida-dialog.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class SalidaDialogComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  salidaForm: FormGroup;
  loading = false;
  clientesFiltrados: Observable<Cliente[]>;
  productoSeleccionado: Producto | null = null;
  clientes: Cliente[] = [];
  /** Cliente resuelto (prefill o paciente). */
  clienteIdResuelto = '';
  clienteNombreResuelto = '';
  /** Spec 034 — alerta si hay vínculo paciente. */
  alergiasPaciente: string[] = [];
  isAdmin = false;

  readonly contextoHistorial: boolean;
  readonly hideRegistrarEnCaja: boolean;
  readonly tituloDialog: string;
  readonly subtituloDialog: string;

  /** Motivo `merma` se persiste como tipo de movimiento `merma` (spec 007). */
  motivosSalida = [
    { valor: 'uso_consulta', etiqueta: 'Uso en Consulta' },
    { valor: 'venta_directa', etiqueta: 'Venta Directa' },
    { valor: 'muestra_medica', etiqueta: 'Muestra Médica' },
    { valor: 'merma', etiqueta: 'Merma / Caducado' },
    { valor: 'robo_perdida', etiqueta: 'Robo / Pérdida' },
    { valor: 'otro', etiqueta: 'Otro' },
  ];

  constructor(
    private fb: FormBuilder,
    private inventarioService: InventarioService,
    public dialogRef: MatDialogRef<SalidaDialogComponent>,
    private dialog: MatDialog,
    private errorMessages: ErrorMessagesService,
    private logger: LoggerService,
    private loadingService: LoadingService,
    private pacientesService: PacientesService,
    private clientesService: ClientesService,
    private visitasService: VisitasService,
    private authProfileService: AuthProfileService,
    @Optional() @Inject(MAT_DIALOG_DATA) public data: SalidaDialogData | null,
    private avisos: AvisosService
  ) {
    const d = data || {};
    this.contextoHistorial = !!d.historialId;
    this.hideRegistrarEnCaja = !!d.hideRegistrarEnCaja || this.contextoHistorial;
    this.tituloDialog = d.titulo || '';
    this.subtituloDialog = d.subtitulo || '';

    this.salidaForm = this.fb.group({
      producto_id: ['', Validators.required],
      cantidad: [d.cantidad && d.cantidad > 0 ? d.cantidad : 1, [Validators.required, Validators.min(0.001)]],
      motivo: [d.motivoDefault || 'uso_consulta', Validators.required],
      observaciones: [d.observaciones || ''],
      destinoCobro: ['visita' as 'caja' | 'visita'],
      cliente_busqueda: [''],
      cliente_id: [d.cliente_id || ''],
      cliente_nombre: [d.clienteNombre || ''],
    });

    this.clientesFiltrados = this.salidaForm.get('cliente_busqueda')!.valueChanges.pipe(
      startWith(''),
      map((value) => {
        if (typeof value === 'string') return this._filtrarClientes(value);
        if (value && typeof value === 'object') {
          return this._filtrarClientes(this.nombreCliente(value as Cliente));
        }
        return this._filtrarClientes('');
      })
    );
  }

  get requiereSelectorCliente(): boolean {
    return this.esVentaDirecta && this.salidaForm.get('destinoCobro')?.value === 'visita' && !this.clienteIdResuelto;
  }

  get destinoEsVisita(): boolean {
    return this.esVentaDirecta && this.salidaForm.get('destinoCobro')?.value === 'visita';
  }

  ngOnInit(): void {
    this.authProfileService.getAccessibleModules().then((modules) => {
      this.isAdmin = modules.includes('usuarios');
      if (!this.isAdmin && !this.hideRegistrarEnCaja) {
        this.salidaForm.patchValue({ destinoCobro: 'visita' });
      }
    });
    this.cargarClientes();
    if (this.data?.productoId) {
      this.salidaForm.patchValue({ producto_id: this.data.productoId });
    }
    if (this.data?.cliente_id) {
      this.clienteIdResuelto = this.data.cliente_id;
      this.clienteNombreResuelto = this.data.clienteNombre || '';
      this.salidaForm.patchValue({
        cliente_id: this.clienteIdResuelto,
        cliente_nombre: this.clienteNombreResuelto,
        cliente_busqueda: this.clienteNombreResuelto,
      });
    }
    const pid = this.data?.pacienteId;
    if (pid) {
      this.pacientesService
        .getPaciente(pid)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (p) => {
            this.alergiasPaciente = normalizeAlergias(p);
            const cid = (p as any)?.cliente_id || (p as any)?.idCliente || '';
            if (cid && !this.clienteIdResuelto) {
              this.clienteIdResuelto = cid;
              this.clienteNombreResuelto = (p as any)?.nombreCliente || (p as any)?.cliente || '';
              this.salidaForm.patchValue({
                cliente_id: cid,
                cliente_nombre: this.clienteNombreResuelto,
              });
            }
          },
          error: () => {
            this.alergiasPaciente = [];
          },
        });
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get esMerma(): boolean {
    return this.salidaForm.get('motivo')?.value === 'merma';
  }

  get esVentaDirecta(): boolean {
    return this.salidaForm.get('motivo')?.value === 'venta_directa';
  }

  get montoVentaSugerido(): number {
    if (!this.productoSeleccionado) return 0;
    const qty = Number(this.salidaForm.get('cantidad')?.value) || 0;
    return Math.round((Number(this.productoSeleccionado.precio_venta) || 0) * qty * 100) / 100;
  }

  /** IVA incluido en el precio al público (no se suma encima). */
  get ivaTrasladadoSugerido(): number {
    if (!this.productoSeleccionado) return 0;
    const qty = Number(this.salidaForm.get('cantidad')?.value) || 0;
    const aplica = !!this.productoSeleccionado.iva_aplicable;
    const d = desglosarPrecioIvaIncluido({
      precioVenta: this.productoSeleccionado.precio_venta,
      costo: this.productoSeleccionado.precio_compra,
      aplicaIva: aplica,
      tasaIva: resolverTasaIva(aplica, this.productoSeleccionado.tasa_iva),
      cantidad: qty > 0 ? qty : 1,
    });
    return d.ivaTrasladado;
  }

  get gananciaVentaSugerida(): number {
    if (!this.productoSeleccionado) return 0;
    const qty = Number(this.salidaForm.get('cantidad')?.value) || 0;
    const aplica = !!this.productoSeleccionado.iva_aplicable;
    return desglosarPrecioIvaIncluido({
      precioVenta: this.productoSeleccionado.precio_venta,
      costo: this.productoSeleccionado.precio_compra,
      aplicaIva: aplica,
      tasaIva: resolverTasaIva(aplica, this.productoSeleccionado.tasa_iva),
      cantidad: qty > 0 ? qty : 1,
    }).ganancia;
  }

  get costoVentaSugerido(): number {
    if (!this.productoSeleccionado) return 0;
    const qty = Number(this.salidaForm.get('cantidad')?.value) || 0;
    return Math.round((Number(this.productoSeleccionado.precio_compra) || 0) * qty * 100) / 100;
  }

  /** Alias usado en plantilla (compat). */
  get montoSugeridoVenta(): number {
    return this.montoVentaSugerido;
  }

  get tituloMostrado(): string {
    if (this.tituloDialog) return this.tituloDialog;
    return this.esMerma ? 'Registrar merma' : 'Registrar salida de productos';
  }

  get subtituloMostrado(): string {
    if (this.subtituloDialog) return this.subtituloDialog;
    if (this.contextoHistorial) {
      const nombre = this.data?.pacienteNombre || 'paciente';
      return `Consumo clínico ligado al historial · ${nombre}`;
    }
    return this.esMerma
      ? 'Registra pérdida o caducidad. No se permite stock negativo y el motivo es obligatorio.'
      : 'Retira unidades del inventario con motivo registrado.';
  }

  cargarClientes(): void {
    this.clientesService
      .getClientes()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (clientes) => {
          this.clientes = (clientes || []).filter((c) => c.activo !== false);
        },
        error: (err) => this.logger.error('Error al cargar clientes:', err),
      });
  }

  private _filtrarClientes(valor: string): Cliente[] {
    const filtro = valor.toLowerCase();
    if (!filtro) return this.clientes.slice(0, 40);
    return this.clientes
      .filter((c) => {
        const nombre = this.nombreCliente(c).toLowerCase();
        const tel = String(c.telefono || '').toLowerCase();
        return nombre.includes(filtro) || tel.includes(filtro);
      })
      .slice(0, 40);
  }

  displayCliente(cliente: Cliente | null): string {
    if (!cliente) return '';
    return this.nombreCliente(cliente);
  }

  onClienteSeleccionado(cliente: Cliente): void {
    if (!cliente?.id) return;
    this.clienteIdResuelto = cliente.id;
    this.clienteNombreResuelto = this.nombreCliente(cliente);
    this.salidaForm.patchValue({
      cliente_id: cliente.id,
      cliente_nombre: this.clienteNombreResuelto,
    });
  }

  nombreCliente(cliente: Cliente): string {
    return String(cliente.nombre || (cliente as Record<string, unknown>)['nombre_completo'] || '');
  }

  private resolverClienteId(formData: Record<string, unknown>): string {
    return this.clienteIdResuelto || String(formData['cliente_id'] || '').trim();
  }

  montoVentaFinal(): number {
    return this.montoVentaSugerido;
  }

  onProductoSeleccionado(sel: ProductoSelection): void {
    const producto = sel.producto;
    this.productoSeleccionado = producto;
    if (!producto) return;
    this.salidaForm.patchValue({
      producto_id: producto.id,
    });
    // Spec 139 — ml, g y tabletas aceptan fracciones (2.5 ml, ½ tableta); piezas, enteras.
    const ctrl = this.salidaForm.get('cantidad');
    ctrl?.setValidators([Validators.required, Validators.min(minimoCantidad(producto.unidad_medida))]);
    ctrl?.updateValueAndValidity();

    if (producto.stock_actual <= 0) {
      this.avisos.aviso('Sin existencias', `«${producto.nombre}» no tiene existencias registradas.`);
    }
  }

  get pasoSalida(): number {
    return pasoCantidad(this.productoSeleccionado?.unidad_medida);
  }

  get unidadSalida(): string {
    return nombreUnidad(this.productoSeleccionado?.unidad_medida);
  }

  get stockResultanteTexto(): string {
    if (!this.productoSeleccionado) return '';
    const n = redondearCantidad(this.productoSeleccionado.stock_actual - (Number(this.salidaForm.get('cantidad')?.value) || 0));
    return textoExistencia(n, this.productoSeleccionado);
  }

  get existenciaTexto(): string {
    return this.productoSeleccionado ? textoExistencia(this.productoSeleccionado.stock_actual, this.productoSeleccionado) : '';
  }

  getStockDisponible(): number {
    return this.productoSeleccionado?.stock_actual || 0;
  }

  isStockInsuficiente(): boolean {
    const cantidad = redondearCantidad(Number(this.salidaForm.get('cantidad')?.value) || 0);
    return cantidad > redondearCantidad(this.getStockDisponible());
  }

  getColorMotivo(): string {
    const motivo = this.salidaForm.get('motivo')?.value;
    const colores: { [key: string]: string } = {
      uso_consulta: '#2196f3',
      venta_directa: '#4caf50',
      muestra_medica: '#ff9800',
      merma: '#f44336',
      robo_perdida: '#9c27b0',
      otro: '#757575',
    };
    return colores[motivo] || '#757575';
  }

  getIconoMotivo(): string {
    const motivo = this.salidaForm.get('motivo')?.value;
    const iconos: { [key: string]: string } = {
      uso_consulta: 'medical_services',
      venta_directa: 'shopping_cart',
      muestra_medica: 'card_giftcard',
      merma: 'report',
      robo_perdida: 'warning',
      otro: 'info',
    };
    return iconos[motivo] || 'info';
  }

  getTextoMotivo(): string {
    const motivo = this.salidaForm.get('motivo')?.value;
    const motivoObj = this.motivosSalida.find((m) => m.valor === motivo);
    return motivoObj?.etiqueta || '';
  }

  /** SC-014: producto controlado / con receta exige historial clínico. */
  private requiereHistorialClinico(producto: Producto): boolean {
    return !!(producto.controlado || producto.requiere_receta);
  }

  async guardar(): Promise<void> {
    if (this.salidaForm.invalid || !this.productoSeleccionado) {
      this.salidaForm.markAllAsTouched();
      this.avisos.revisa(this.productoSeleccionado ? 'Pon la cantidad (mayor a cero) y el motivo.' : 'Elige el producto.');
      return;
    }

    if (this.isStockInsuficiente()) {
      this.avisos.revisa(
        `Solo hay ${this.existenciaTexto} y pediste ${this.salidaForm.get('cantidad')?.value} ${this.unidadSalida}.`,
        'No alcanza la existencia'
      );
      return;
    }

    if (this.requiereHistorialClinico(this.productoSeleccionado) && !this.data?.historialId) {
      this.avisos.aviso('Va con consulta', 'Este producto es controlado o con receta: regístralo desde la consulta del paciente.');
      return;
    }

    const formData = this.salidaForm.value;
    if (formData.motivo === 'venta_directa' && formData.destinoCobro === 'visita' && !this.hideRegistrarEnCaja) {
      const clienteId = this.resolverClienteId(formData);
      if (!clienteId) {
        this.avisos.revisa('Elige el cliente dueño del ticket.');
        return;
      }
    }

    if (
      formData.motivo === 'venta_directa' &&
      formData.destinoCobro === 'caja' &&
      !this.hideRegistrarEnCaja &&
      this.productoSeleccionado?.id
    ) {
      this.abrirPosConProducto(formData.cantidad);
      this.dialogRef.close({ ok: true, redirigidoPos: true });
      return;
    }

    this.loading = true;
    this.loadingService.show(LOADING_MESSAGES.saving);

    try {
      const motivoTexto = this.motivosSalida.find((m) => m.valor === formData.motivo)?.etiqueta || formData.motivo;
      const motivoCompleto = `${motivoTexto}. ${formData.observaciones || ''}`.trim();
      const pacienteId = this.data?.pacienteId;
      const historialId = this.data?.historialId;

      let movimientoId: string | undefined;
      if (formData.motivo === 'merma') {
        movimientoId = await this.inventarioService.registrarMerma(
          formData.producto_id,
          formData.cantidad,
          motivoCompleto,
          formData.observaciones
        );
      } else {
        movimientoId = await this.inventarioService.registrarSalida(
          formData.producto_id,
          formData.cantidad,
          motivoCompleto,
          pacienteId,
          historialId,
          undefined,
          formData.observaciones
        );
      }

      const nuevoStock = redondearCantidad(this.productoSeleccionado.stock_actual - Number(formData.cantidad));
      const tituloExito = formData.motivo === 'merma' ? 'Merma registrada' : 'Salida registrada';

      this.loadingService.hide();
      this.loading = false;

      if (
        formData.motivo === 'venta_directa' &&
        formData.destinoCobro === 'visita' &&
        !this.hideRegistrarEnCaja &&
        movimientoId
      ) {
        await this.abrirVisitaTrasVenta(movimientoId, formData.cantidad, formData);
        this.dialogRef.close({ ok: true, movimientoId });
        return;
      }

      const quedan = textoExistencia(nuevoStock, this.productoSeleccionado);
      this.avisos.listo(tituloExito, `${this.productoSeleccionado.nombre}: quedan ${quedan}`);
      if (nuevoStock <= (this.productoSeleccionado.stock_minimo || 0)) {
        setTimeout(() => this.avisos.aviso('Se está acabando', `${this.productoSeleccionado?.nombre}: quedan ${quedan}. Considera pedir más.`), 3200);
      }

      this.dialogRef.close({ ok: true, movimientoId });
    } catch (error) {
      this.logger.error('Error al registrar salida/merma:', error);
      const contexto = this.esMerma ? 'registrar merma' : 'registrar salida';
      void this.avisos.error(error, contexto);
      this.loadingService.hide();
      this.loading = false;
    }
  }

  /** Spec 070 — venta desde inventario cobra en POS (mostrador), no en caja suelta. */
  private abrirPosConProducto(cantidad: number): void {
    const producto = this.productoSeleccionado!;
    this.dialog.open(VisitaDialogComponent, {
      ...ADMIN_DIALOG_FORM,
      data: {
        ventaMostrador: true,
        esMostrador: true,
        productoId: producto.id,
        productoCantidad: Math.max(1, Number(cantidad) || 1),
      },
    });
  }

  /** Spec 042 — venta directa → línea en ticket de visita del día. */
  private async abrirVisitaTrasVenta(
    movimientoInventarioId: string,
    cantidad: number,
    formData: Record<string, unknown>
  ): Promise<void> {
    const producto = this.productoSeleccionado!;
    const clienteId = this.resolverClienteId(formData);
    const clienteNombre = this.clienteNombreResuelto || String(formData['cliente_nombre'] || '').trim();
    const pacienteId = this.data?.pacienteId;
    const pacienteNombre = this.data?.pacienteNombre;

    let monto = this.montoVentaFinal();
    monto =
      (await promptMontoVisita(
        'Monto de la venta',
        `¿Cuánto se cobrará por ${producto.nombre} × ${cantidad}?`,
        monto
      )) ?? 0;
    if (!(monto > 0)) {
      await Swal.fire({
        icon: 'info',
        title: 'Salida registrada sin ticket',
        text: 'El stock se descontó. Agrega la venta a la cuenta del día manualmente desde Cuenta del día.',
        confirmButtonText: 'Entendido',
      });
      return;
    }

    this.loadingService.show(LOADING_MESSAGES.saving);
    try {
      const { visitaId } = await this.visitasService.agregarServicioAVisita({
        cliente_id: clienteId,
        cliente: clienteNombre,
        paciente_id: pacienteId,
        paciente: pacienteNombre,
        descripcion: `Venta · ${producto.nombre} × ${cantidad}`,
        monto,
        categoria: 'venta_producto',
        productoId: producto.id,
        movimientoInventarioId,
      });
      const visita = await this.visitasService.getVisita(visitaId);
      this.dialog.open(VisitaDialogComponent, {
        ...ADMIN_DIALOG_FORM,
        data: {
          visita: visita || undefined,
          cliente_id: clienteId,
          cliente: clienteNombre,
        },
      });
      await Swal.fire({
        icon: 'success',
        title: 'Agregado al ticket',
        timer: 1400,
        showConfirmButton: false,
      });
    } catch (err) {
      this.logger.error('No se pudo agregar venta→visita:', err);
      await void this.avisos.error(err, 'agregar venta a visita');
    } finally {
      this.loadingService.hide();
    }
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  hasError(campo: string, error: string): boolean {
    const control = this.salidaForm.get(campo);
    return !!(control && control.hasError(error) && (control.dirty || control.touched));
  }
}
