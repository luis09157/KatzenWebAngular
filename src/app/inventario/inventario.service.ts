import { Injectable } from '@angular/core';
import firebase from 'firebase/compat/app';
import 'firebase/compat/database';
import { AngularFireDatabase } from '@angular/fire/compat/database';
import { Observable, map, catchError, throwError, firstValueFrom, of, combineLatest } from 'rxjs';
import {
  CategoriaProducto,
  Producto,
  ProductoFormData,
  Movimiento,
  Proveedor,
  ProveedorFormData,
  OrdenCompra,
  Alerta,
  EstadisticasInventario,
} from '../shared/inventario.models';
import { CurrentStaffService } from '../core/services/current-staff.service';
import { AuthProfileService } from '../core/services/auth-profile.service';
import { staffRoleIsVeterinarioOperativo } from '../core/config/staff-role.config';
import { stampRtdbIdAfterPush } from '../core/utils/rtdb-push.util';
import { omitUndefinedRtdb } from '../core/utils/omit-undefined-rtdb.util';
import { cambiosParaEditar } from '../core/utils/rtdb-editar.util';
import type { EntradaPendiente } from '../visitas/ticket-atomico.util';
import { sugerirIvaPorCategoria } from '../core/utils/precio-margen.util';
import { contarAccion } from '../core/diagnostico/diagnostico.service';
import type { FilaPlan } from './importar/importar-inventario.util';

/** Spec 133 — cómo terminó cada fila de una importación. */
export interface ResultadoFilaImport {
  fila: number;
  ok: boolean;
  productoId?: string;
  mensaje: string;
}
import { calcularNuevoStock, validarMotivoMovimiento } from './inventario-stock.util';
import { ErrorDeDato } from '../core/avisos/avisos.util';
import {
  LoteProducto,
  LoteTomado,
  caducidadMasProxima,
  consumirFefo,
  fechaCaducidadIso,
  ordenFefo,
} from './lotes.util';
import { redondearCantidad } from './inventario-unidades.util';
import { caducidadAlRecibir } from './almacen/almacen.util';
import { generarCodigoInternoProducto, presetProductoPorCategoria } from './productos/producto-identificacion.util';

/** Spec 139 — datos del lote al registrar «Llegó mercancía» (antes se pedían y se perdían). */
export interface DatosLoteEntrada {
  lote_numero?: string;
  lote_fecha_caducidad?: unknown;
  proveedor_id?: string;
  numero_factura?: string;
}

import { alertaSigueVigente, requiereAlertaReorden, requiereAlertaStockBajo } from './inventario-alertas.util';
/** Spec 146 — un renglón de «Llegó mercancía»: producto del catálogo o uno que se da de alta ahí mismo. */
export interface LineaEntrada {
  productoId?: string;
  nuevo?: { nombre: string; categoria: CategoriaProducto; codigo?: string };
  cantidad: number;
  /** yyyy-mm-dd */
  caducidad?: string | null;
  lote?: string;
  /** Solo si lo escribe administración; si falta, se usa el costo del catálogo. */
  costoUnitario?: number;
}

/** Lo que se necesita para deshacer una entrada recién guardada. */
export interface EntradaGuardada {
  lineas: {
    productoId: string;
    cantidad: number;
    nuevo: boolean;
    loteId?: string;
    caducidadAnterior: string | null;
    loteAnterior: string | null;
  }[];
}

@Injectable({
  providedIn: 'root',
})
export class InventarioService {
  private readonly productosPath = 'Katzen/Inventario/Productos';
  private readonly movimientosPath = 'Katzen/Inventario/Movimientos';
  private readonly proveedoresPath = 'Katzen/Inventario/Proveedores';
  private readonly alertasPath = 'Katzen/Inventario/Alertas';
  private readonly lotesPath = 'Katzen/Inventario/Lotes';
  /** Última salida de esta pantalla, para poder deshacerla sin perder de qué lote salió. */
  private ultimaSalida?: {
    movimientoId: string;
    productoId: string;
    cantidad: number;
    lotes: Promise<LoteTomado[]>;
  };
  /** Salidas cuyo descuento de lotes todavía se está guardando (spec 156). */
  private readonly lotesPorAnotar = new Map<string, Promise<LoteTomado[]>>();

  constructor(
    private db: AngularFireDatabase,
    private currentStaff: CurrentStaffService,
    private authProfile: AuthProfileService
  ) {
    console.log('✅ InventarioService inicializado');
  }

  // ==================== PRODUCTOS ====================

  getProductos(): Observable<Producto[]> {
    console.log('🔄 Obteniendo productos...');
    return this.db
      .list<Producto>(this.productosPath)
      .snapshotChanges()
      .pipe(
        map((changes) => {
          const productos = changes
            .map((c) => ({ id: c.payload.key, ...c.payload.val() }))
            .filter((p) => p.activo !== false)
            .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || '')));

          console.log(`✅ ${productos.length} productos obtenidos`);
          return productos;
        }),
        catchError((error) => {
          console.error('❌ Error al obtener productos:', error);
          return throwError(() => error);
        })
      );
  }

  /** Spec 133 — todo el catálogo, también los productos ocultos (para no duplicarlos al importar). */
  async leerCatalogoCompleto(): Promise<Producto[]> {
    const snap = await this.db.database.ref(this.productosPath).once('value');
    const val = (snap.val() || {}) as Record<string, Producto>;
    return Object.entries(val)
      .filter(([, p]) => p && typeof p === 'object')
      .map(([id, p]) => ({ ...p, id }));
  }

  getProductosPorCategoria(categoria: string): Observable<Producto[]> {
    return this.getProductos().pipe(map((productos) => productos.filter((p) => p.categoria === categoria)));
  }

  getProductosBajoStock(): Observable<Producto[]> {
    return this.getProductos().pipe(map((productos) => productos.filter((p) => requiereAlertaStockBajo(p))));
  }

  getProductosPorCaducar(dias: number = 30): Observable<Producto[]> {
    const hoy = new Date();
    const fechaLimite = new Date();
    fechaLimite.setDate(hoy.getDate() + dias);

    return this.getProductos().pipe(
      map((productos) =>
        productos.filter((p) => {
          if (!p.fecha_caducidad) return false;
          const fechaCad = new Date(p.fecha_caducidad);
          return fechaCad <= fechaLimite && fechaCad >= hoy;
        })
      )
    );
  }

  getProductoById(id: string): Observable<Producto | null> {
    return this.db
      .object<Producto>(`${this.productosPath}/${id}`)
      .valueChanges()
      .pipe(map((producto) => (producto ? { id, ...producto } : null)));
  }

  async crearProducto(productoData: ProductoFormData): Promise<string> {
    try {
      console.log('🔄 Creando producto:', productoData.nombre);

      // Código único. Spec 139: consulta por índice en vez de bajar todo el catálogo en cada alta
      // (con cientos de productos «Guardar y agregar otro» se sentía atorado).
      const codigo = String(productoData.codigo_barras || '').trim();
      if (codigo && (await this.existeCodigoActivo(codigo))) {
        throw new ErrorDeDato('Ya existe un producto con este código de barras');
      }

      const id = await this.crearProductoSinRevisar(productoData, 'Inventario inicial (alta de producto)');
      contarAccion('Alta de producto');
      return id;
    } catch (error) {
      console.error('❌ Error al crear producto:', error);
      throw error;
    }
  }

  /** true si un producto activo ya usa ese código (texto o número, como venga de importaciones viejas). */
  async existeCodigoActivo(codigo: string, exceptoId?: string): Promise<boolean> {
    const valores: (string | number)[] = [codigo];
    if (/^\d+$/.test(codigo) && Number.isSafeInteger(Number(codigo))) valores.push(Number(codigo));
    for (const v of valores) {
      const snap = await this.db.database
        .ref(this.productosPath)
        .orderByChild('codigo_barras')
        .equalTo(v)
        .once('value');
      const filas = Object.entries((snap.val() || {}) as Record<string, { activo?: boolean }>);
      if (filas.some(([id, p]) => id !== exceptoId && p?.activo !== false)) return true;
    }
    return false;
  }

  /**
   * Alta sin volver a leer el catálogo (el llamador ya revisó el código). Spec 133: la existencia
   * inicial entra como movimiento «entrada» (antes se escribía directo en `stock_actual` y el
   * historial del producto no explicaba de dónde salieron esas piezas).
   */
  private async crearProductoSinRevisar(productoData: ProductoFormData, motivoInicial: string): Promise<string> {
    if (productoData.visiblePos !== false && !(productoData.precio_venta > productoData.precio_compra)) {
      throw new ErrorDeDato(
        'El costo debe ser menor que el precio de venta. Si el costo es igual o mayor a la venta, no hay ganancia.'
      );
    }

    const margen =
      productoData.precio_compra > 0
        ? ((productoData.precio_venta - productoData.precio_compra) / productoData.precio_compra) * 100
        : 0;

    const timestamp = new Date().toISOString();
    const { stock_inicial, ...productoSinInicial } = productoData;
    const inicial = Math.max(0, redondearCantidad(Number(stock_inicial) || 0));

    const id = this.db.createPushId();
    const producto: Producto = omitUndefinedRtdb({
      ...productoSinInicial,
      id,
      tasa_iva: productoData.tasa_iva != null ? Number(productoData.tasa_iva) : productoData.iva_aplicable ? 16 : 0,
      stock_actual: 0,
      margen_ganancia: parseFloat(margen.toFixed(2)),
      proveedores_alternos: [],
      activo: true,
      created_at: timestamp,
      updated_at: timestamp,
    }) as Producto;

    const updates: Record<string, unknown> = { [`${this.productosPath}/${id}`]: producto };
    if (inicial > 0) {
      // Producto y su movimiento de entrada en UNA escritura: quedan los dos o ninguno.
      producto.stock_actual = inicial;
      const movimientoId = this.db.createPushId();
      const costo = Number(productoData.precio_compra) || 0;
      updates[`${this.movimientosPath}/${movimientoId}`] = omitUndefinedRtdb({
        id: movimientoId,
        tipo: 'entrada',
        producto_id: id,
        cantidad: inicial,
        costo_unitario: costo,
        costo_total: Math.round(inicial * costo * 100) / 100,
        motivo: motivoInicial,
        observaciones: '',
        usuario_responsable_id: await this.currentStaff.getStaffId(),
        cantidad_anterior: 0,
        cantidad_nueva: inicial,
        created_at: timestamp,
      });
    }
    // Spec 139 — si al dar de alta ya trae caducidad (o lote), la existencia inicial queda como su primer lote.
    const cadInicial = fechaCaducidadIso(productoData.fecha_caducidad);
    if (inicial > 0 && (cadInicial || productoData.lote_actual)) {
      const loteId = this.db.createPushId();
      updates[`${this.lotesPath}/${id}/${loteId}`] = this.nuevoLote(
        id,
        loteId,
        inicial,
        {
          lote_numero: productoData.lote_actual,
          lote_fecha_caducidad: cadInicial,
          proveedor_id: productoData.proveedor_principal_id,
        },
        timestamp
      );
    }
    if (cadInicial) producto.fecha_caducidad = cadInicial;
    await this.db.database.ref().update(updates);
    console.log('✅ Producto creado exitosamente con ID:', id);
    return id;
  }

  /**
   * Spec 133 — aplica las filas de una importación ya revisada (ver `planearImportacion`). Va fila
   * por fila: si una falla, se anota y se sigue con las demás. Volver a importar el mismo archivo
   * no duplica: lo que ya quedó igual sale «sin cambios» en el plan.
   * - crear: producto nuevo + su entrada «Inventario inicial (importado)» en una escritura.
   * - actualizar: precios (si se pidió) y existencia contada como «ajuste» (deja el número contado).
   */
  async importarFilas(
    filas: FilaPlan[],
    catalogo: Producto[],
    onProgreso?: (hechas: number, total: number) => void
  ): Promise<ResultadoFilaImport[]> {
    const aplicar = filas.filter((f) => f.accion === 'crear' || f.accion === 'actualizar');
    if (aplicar.some((f) => f.accion === 'actualizar' && f.existencia !== null)) {
      await this.assertPuedeRegistrarAjuste();
    }
    const ident = await import('./productos/producto-identificacion.util');
    const usados = new Set(
      catalogo
        .flatMap((p) => [p.codigo_barras, p.pdvCodigo])
        .map((c) =>
          String(c || '')
            .replace(/\s+/g, '')
            .toUpperCase()
        )
        .filter(Boolean)
    );
    const resultados: ResultadoFilaImport[] = [];
    let hechas = 0;
    for (const f of aplicar) {
      try {
        if (f.accion === 'crear' && f.nuevo) {
          const n = f.nuevo;
          let codigo = n.codigo.trim();
          if (codigo && usados.has(codigo.replace(/\s+/g, '').toUpperCase())) {
            throw new ErrorDeDato(`El código ${codigo} ya lo usa otro producto.`);
          }
          while (!codigo || usados.has(codigo.toUpperCase())) codigo = ident.generarCodigoInternoProducto(n.categoria);
          usados.add(codigo.replace(/\s+/g, '').toUpperCase());
          const preset = ident.presetProductoPorCategoria(n.categoria);
          const iva = sugerirIvaPorCategoria(n.categoria);
          const minimo = n.stock_minimo ?? 0;
          const productoId = await this.crearProductoSinRevisar(
            omitUndefinedRtdb({
              codigo_barras: codigo,
              nombre: n.nombre,
              descripcion: '',
              categoria: n.categoria,
              subcategoria: '',
              marca: ident.marcaProductoODefault(n.marca),
              presentacion: n.presentacion || preset.presentacion,
              unidad_medida: n.unidad || preset.unidad,
              stock_minimo: minimo,
              stock_maximo: Math.max(100, Math.ceil(minimo * 4)),
              punto_reorden: minimo,
              ubicacion_almacen: n.ubicacion,
              requiere_refrigeracion: preset.requiere_refrigeracion,
              fecha_caducidad_alerta_dias: preset.fecha_caducidad_alerta_dias,
              precio_compra: n.precio_compra,
              precio_venta: n.precio_venta,
              iva_aplicable: iva.iva_aplicable,
              tasa_iva: iva.tasa_iva,
              proveedor_principal_id: '',
              requiere_receta: false,
              controlado: false,
              stock_inicial: f.existencia ?? 0,
              ...(n.caducidad ? { fecha_caducidad: n.caducidad } : {}),
            }) as ProductoFormData,
            'Inventario inicial (importado)'
          );
          resultados.push({ fila: f.fila, ok: true, productoId, mensaje: 'Producto dado de alta' });
        } else if (f.accion === 'actualizar' && f.productoId) {
          const campos: Partial<Producto> = {
            ...(f.precios || {}),
            ...(f.ubicacion ? { ubicacion_almacen: f.ubicacion } : {}),
          };
          if (Object.keys(campos).length) {
            await this.actualizarProducto(f.productoId, campos);
          }
          if (f.existencia !== null && f.existencia !== f.existenciaAnterior) {
            await this.registrarAjuste(
              f.productoId,
              f.existencia,
              'Conteo de inventario (importado)',
              `Fila ${f.fila} del archivo`
            );
          }
          resultados.push({ fila: f.fila, ok: true, productoId: f.productoId, mensaje: 'Actualizado' });
        }
      } catch (error) {
        resultados.push({ fila: f.fila, ok: false, mensaje: error instanceof Error ? error.message : String(error) });
      }
      hechas++;
      onProgreso?.(hechas, aplicar.length);
    }
    const ok = resultados.filter((r) => r.ok).length;
    if (ok) contarAccion('Productos importados', ok);
    return resultados;
  }

  async actualizarProducto(id: string, cambios: Partial<Producto>): Promise<void> {
    try {
      console.log('🔄 Actualizando producto:', id);

      const codigo = String(cambios.codigo_barras || '').trim();
      if (codigo && (await this.existeCodigoActivo(codigo, id))) {
        const propio = (await this.db.database.ref(`${this.productosPath}/${id}/codigo_barras`).once('value')).val();
        // Un repetido de antes no impide corregir lo demás; solo no se puede crear uno nuevo.
        if (String(propio ?? '').trim() !== codigo) {
          throw new ErrorDeDato('Ya existe un producto con este código de barras');
        }
      }

      // Recalcular margen si cambian precios
      if (cambios.precio_compra !== undefined || cambios.precio_venta !== undefined) {
        const productoActual = await firstValueFrom(this.getProductoById(id));
        if (productoActual) {
          const precioCompra = cambios.precio_compra ?? productoActual.precio_compra;
          const precioVenta = cambios.precio_venta ?? productoActual.precio_venta;

          const seVende = (cambios.visiblePos ?? productoActual.visiblePos) !== false;
          if (seVende && !(precioVenta > precioCompra)) {
            throw new ErrorDeDato(
              'El costo debe ser menor que el precio de venta. Si el costo es igual o mayor a la venta, no hay ganancia.'
            );
          }

          if (seVende && precioCompra > 0) {
            cambios.margen_ganancia = parseFloat((((precioVenta - precioCompra) / precioCompra) * 100).toFixed(2));
          }
        }
      }

      // Spec 146: al ponerle precio deja de estar pendiente y ya se ofrece en Cobrar.
      if (Number(cambios.precio_venta) > 0) (cambios as Record<string, unknown>)['falta_precio'] = null;
      cambios.updated_at = new Date().toISOString();
      await this.db
        .object<Producto>(`${this.productosPath}/${id}`)
        .update(cambiosParaEditar(cambios as Record<string, unknown>));
      console.log('✅ Producto actualizado exitosamente');
    } catch (error) {
      console.error('❌ Error al actualizar producto:', error);
      throw error;
    }
  }

  async eliminarProducto(id: string): Promise<void> {
    return this.actualizarProducto(id, { activo: false });
  }

  buscarProductos(texto: string): Observable<Producto[]> {
    const textoLower = String(texto || '').toLowerCase();
    // Spec 140 — productos viejos pueden traer código numérico o sin descripción/marca: no tronar.
    const t = (v: unknown) => String(v ?? '').toLowerCase();
    return this.getProductos().pipe(
      map((productos) =>
        productos.filter(
          (p) =>
            t(p.nombre).includes(textoLower) ||
            t(p.codigo_barras).includes(textoLower) ||
            t(p.descripcion).includes(textoLower) ||
            t(p.marca).includes(textoLower)
        )
      )
    );
  }

  // ==================== MOVIMIENTOS ====================

  async registrarEntrada(
    productoId: string,
    cantidad: number,
    costoUnitario: number,
    motivo: string = 'Entrada por compra',
    ordenCompraId?: string,
    observaciones?: string,
    lote?: DatosLoteEntrada
  ): Promise<void> {
    const usuarioId = await this.currentStaff.getStaffId();
    const qty = redondearCantidad(cantidad);
    const cad = fechaCaducidadIso(lote?.lote_fecha_caducidad);
    const numLote = String(lote?.lote_numero || '').trim();
    const movimientoId = await this.registrarMovimiento(
      omitUndefinedRtdb({
        tipo: 'entrada',
        producto_id: productoId,
        cantidad: qty,
        costo_unitario: costoUnitario,
        costo_total: Math.round(qty * costoUnitario * 100) / 100,
        motivo: motivo,
        ...(ordenCompraId ? { orden_compra_id: ordenCompraId } : {}),
        ...(numLote ? { lote_numero: numLote } : {}),
        ...(cad ? { fecha_caducidad: cad } : {}),
        ...(lote?.proveedor_id ? { proveedor_id: lote.proveedor_id } : {}),
        ...(lote?.numero_factura ? { numero_factura: String(lote.numero_factura).trim() } : {}),
        observaciones: observaciones || '',
        usuario_responsable_id: usuarioId,
        cantidad_anterior: 0,
        cantidad_nueva: 0,
        created_at: new Date().toISOString(),
      }) as Movimiento
    );
    // Spec 139 — el lote (con su caducidad) queda guardado y el producto muestra la caducidad más próxima.
    if (numLote || cad) {
      await this.guardarLoteDeEntrada(productoId, movimientoId, qty, {
        ...lote,
        lote_numero: numLote,
        lote_fecha_caducidad: cad,
      });
    }
  }

  getLotes(productoId: string): Observable<LoteProducto[]> {
    return this.db
      .list<LoteProducto>(`${this.lotesPath}/${productoId}`)
      .valueChanges()
      .pipe(map((l) => (l || []).filter((x) => x && x.activo !== false)));
  }

  private nuevoLote(
    productoId: string,
    loteId: string,
    cantidad: number,
    d: DatosLoteEntrada,
    fecha: string,
    movimientoId?: string
  ): LoteProducto {
    return omitUndefinedRtdb({
      id: loteId,
      producto_id: productoId,
      numero_lote: String(d.lote_numero || '').trim(),
      fecha_caducidad: fechaCaducidadIso(d.lote_fecha_caducidad),
      cantidad_inicial: cantidad,
      cantidad_actual: cantidad,
      proveedor_id: d.proveedor_id || undefined,
      numero_factura: d.numero_factura || undefined,
      movimiento_id: movimientoId,
      fecha_ingreso: fecha,
      activo: true,
    }) as LoteProducto;
  }

  private async leerLotes(productoId: string): Promise<LoteProducto[]> {
    const snap = await this.db.database.ref(`${this.lotesPath}/${productoId}`).once('value');
    return Object.values((snap.val() || {}) as Record<string, LoteProducto>).filter((l) => l && l.activo !== false);
  }

  /** Lote nuevo + caducidad más próxima del producto en una sola escritura. */
  private async guardarLoteDeEntrada(
    productoId: string,
    movimientoId: string,
    cantidad: number,
    d: DatosLoteEntrada
  ): Promise<void> {
    const loteId = this.db.createPushId();
    const lote = this.nuevoLote(productoId, loteId, cantidad, d, new Date().toISOString(), movimientoId);
    const lotes = [...(await this.leerLotes(productoId)), lote];
    const prox = caducidadMasProxima(lotes);
    const updates: Record<string, unknown> = { [`${this.lotesPath}/${productoId}/${loteId}`]: lote };
    if (prox.fecha) {
      updates[`${this.productosPath}/${productoId}/fecha_caducidad`] = prox.fecha;
      updates[`${this.productosPath}/${productoId}/lote_actual`] = prox.lote;
    }
    await this.db.database.ref().update(updates);
  }

  /**
   * Spec 139 — al sacar producto se descuenta primero del lote que caduca antes. Si falla, la salida
   * ya quedó (las existencias del producto mandan); solo se anota el problema.
   * Spec 156 — en el movimiento queda de qué lotes salió, para regresarlo ahí si se devuelve.
   */
  private async descontarLotes(productoId: string, cantidad: number, movimientoId: string): Promise<LoteTomado[]> {
    try {
      const lotes = await this.leerLotes(productoId);
      if (!lotes.length) return [];
      const { cambios } = consumirFefo(lotes, cantidad);
      if (!cambios.length) return [];
      const updates: Record<string, unknown> = {};
      for (const c of cambios) updates[`${this.lotesPath}/${productoId}/${c.id}/cantidad_actual`] = c.cantidad_actual;
      const despues = lotes.map((l) => {
        const c = cambios.find((x) => x.id === l.id);
        return c ? { ...l, cantidad_actual: c.cantidad_actual } : l;
      });
      const prox = caducidadMasProxima(despues);
      updates[`${this.productosPath}/${productoId}/fecha_caducidad`] = prox.fecha || null;
      updates[`${this.productosPath}/${productoId}/lote_actual`] = prox.lote || null;
      const lotesTomados = cambios.map(({ id, tomado }) => ({ id, cantidad: tomado }));
      updates[`${this.movimientosPath}/${movimientoId}/lotes`] = lotesTomados;
      await this.db.database.ref().update(updates);
      return lotesTomados;
    } catch (error) {
      console.error('No se pudo descontar el lote (la salida sí quedó):', error);
      return [];
    }
  }

  async registrarSalida(
    productoId: string,
    cantidad: number,
    motivo: string,
    pacienteId?: string,
    historialId?: string,
    ventaId?: string,
    observaciones?: string,
    /** Spec 042/045 — ticket de visita del día. */
    visitaId?: string
  ): Promise<string> {
    console.log('🔄 Registrando salida de producto...');
    const usuarioId = await this.currentStaff.getStaffId();
    const snap = await this.db.database.ref(`${this.productosPath}/${productoId}`).once('value');
    const producto = snap.val() as { precio_compra?: number } | null;
    const costoUnitario = Math.max(0, Number(producto?.precio_compra) || 0);
    const qty = redondearCantidad(Number(cantidad) || 0);
    const movimiento: Movimiento = {
      tipo: 'salida',
      producto_id: productoId,
      cantidad: qty,
      costo_unitario: costoUnitario,
      costo_total: Math.round(costoUnitario * qty * 100) / 100,
      motivo: motivo,
      usuario_responsable_id: usuarioId,
      observaciones: observaciones || '',
      cantidad_anterior: 0,
      cantidad_nueva: 0,
      created_at: new Date().toISOString(),
    };
    // Spec 065 — venta de mostrador: no hay paciente/visita aún; RTDB rechaza `undefined`.
    if (pacienteId) movimiento.paciente_id = pacienteId;
    if (historialId) movimiento.historial_clinico_id = historialId;
    if (ventaId) movimiento.venta_id = ventaId;
    if (visitaId) movimiento.visitaId = visitaId;
    const id = await this.registrarMovimiento(movimiento);
    const lotes = this.descontarLotes(productoId, qty, id);
    this.lotesPorAnotar.set(id, lotes);
    void lotes.finally(() => this.lotesPorAnotar.delete(id));
    this.ultimaSalida = { movimientoId: id, productoId, cantidad: qty, lotes };
    return id;
  }

  /** Spec 156 — de qué lotes salió este movimiento (vacío si no había lotes o la salida es anterior). */
  async lotesDeSalida(movimientoId: string): Promise<LoteTomado[]> {
    const enCurso = this.lotesPorAnotar.get(movimientoId);
    if (enCurso) return enCurso;
    const val = (await this.db.database.ref(`${this.movimientosPath}/${movimientoId}/lotes`).once('value')).val();
    return Object.values((val || {}) as Record<string, LoteTomado>).filter((l) => l?.id && Number(l.cantidad) > 0);
  }

  /** Regresa la salida de una venta que no se pudo guardar, a los mismos lotes de donde salió. */
  async revertirSalida(movimientoId: string, productoId: string, cantidad: number, nota: string): Promise<void> {
    const lotes = await this.lotesDeSalida(movimientoId);
    const noEncontrados = await this.regresarAlInventario([{ productoId, cantidad, lotes }], {
      motivo: 'Reverso de venta no guardada',
      observaciones: nota,
    });
    if (noEncontrados.length) throw new ErrorDeDato('El producto ya no existe en el inventario.');
  }

  /** Regresa la última salida de esta pantalla a la existencia y a los mismos lotes de donde salió. */
  async deshacerSalida(movimientoId: string): Promise<void> {
    const salida = this.ultimaSalida;
    if (salida?.movimientoId !== movimientoId) {
      throw new ErrorDeDato('Esa salida ya no se puede deshacer aquí. Corrígela en Contar.');
    }
    const { productoId, cantidad } = salida;
    await this.regresarAlInventario([{ productoId, cantidad, lotes: await salida.lotes }], {
      motivo: 'Se deshizo una salida',
      observaciones: '',
    });
    if (this.ultimaSalida === salida) this.ultimaSalida = undefined;
  }

  async registrarMerma(productoId: string, cantidad: number, motivo: string, observaciones?: string): Promise<string> {
    const usuarioId = await this.currentStaff.getStaffId();
    const qty = redondearCantidad(cantidad);
    const id = await this.registrarMovimiento({
      tipo: 'merma',
      producto_id: productoId,
      cantidad: qty,
      costo_unitario: 0,
      costo_total: 0,
      motivo: motivo,
      usuario_responsable_id: usuarioId,
      observaciones: observaciones || '',
      cantidad_anterior: 0,
      cantidad_nueva: 0,
      created_at: new Date().toISOString(),
    });
    void this.descontarLotes(productoId, qty, id);
    return id;
  }

  async registrarAjuste(productoId: string, nuevoStock: number, motivo: string, observaciones?: string): Promise<void> {
    console.log('🔄 Registrando ajuste de inventario...');
    await this.assertPuedeRegistrarAjuste();
    const usuarioId = await this.currentStaff.getStaffId();
    await this.registrarMovimiento({
      tipo: 'ajuste',
      producto_id: productoId,
      cantidad: nuevoStock,
      costo_unitario: 0,
      costo_total: 0,
      motivo: motivo,
      usuario_responsable_id: usuarioId,
      observaciones: observaciones || '',
      cantidad_anterior: 0,
      cantidad_nueva: 0,
      created_at: new Date().toISOString(),
    });
  }

  /**
   * Autorización supervisor ligera (decisión #12): administrador o doctor.
   * Flujo dual / PIN formal = SC futuro (spec 007 SC-009).
   */
  async assertPuedeRegistrarAjuste(): Promise<void> {
    const role = await this.authProfile.getEffectiveStaffRole();
    if (!staffRoleIsVeterinarioOperativo(role)) {
      throw new ErrorDeDato('Solo un supervisor (administrador o veterinario) puede registrar ajustes de inventario');
    }
  }

  private async registrarMovimiento(movimiento: Movimiento): Promise<string> {
    try {
      console.log('🔄 Registrando movimiento:', movimiento.tipo);

      const motivoError = validarMotivoMovimiento(movimiento.tipo, movimiento.motivo);
      if (motivoError) {
        throw new ErrorDeDato(motivoError);
      }

      const productoPath = `${this.productosPath}/${movimiento.producto_id}`;
      let stockError: string | null = null;

      const txResult = await this.db.database.ref(productoPath).transaction((producto) => {
        // Spec 127: `null` puede ser solo «aún no está en memoria». Se devuelve igual para que Firebase
        // reintente con el dato del servidor; si de verdad no existe, queda este error.
        stockError = null;
        if (!producto) {
          stockError = 'Producto no encontrado';
          return producto;
        }

        const cantidadAnterior = producto.stock_actual ?? 0;
        const calculo = calcularNuevoStock(movimiento.tipo, cantidadAnterior, movimiento.cantidad);

        if (calculo.ok === false) {
          stockError = calculo.error;
          return undefined;
        }

        movimiento.cantidad_anterior = cantidadAnterior;
        movimiento.cantidad_nueva = calculo.nuevoStock;
        return { ...producto, stock_actual: calculo.nuevoStock };
      });

      if (stockError) {
        throw stockError === 'Producto no encontrado' ? new Error(stockError) : new ErrorDeDato(stockError);
      }
      if (!txResult.committed) {
        throw new Error('No se pudo actualizar el stock del producto');
      }

      // Spec 127: el movimiento va en una sola escritura (con su `id`). Si no se guarda, se deshace el
      // cambio de existencias para que no quede uno sin el otro.
      const movimientoId = this.db.createPushId();
      try {
        await this.db
          .object(`${this.movimientosPath}/${movimientoId}`)
          .set(omitUndefinedRtdb({ ...movimiento, id: movimientoId }));
      } catch (error) {
        const delta = movimiento.cantidad_nueva - movimiento.cantidad_anterior;
        await this.db.database
          .ref(`${productoPath}/stock_actual`)
          .transaction((actual) => (actual == null ? actual : Number(actual) - delta));
        throw error;
      }
      // Spec 139 — revisar alertas no detiene el guardado (antes se esperaba antes de cerrar el diálogo).
      void this.verificarYCrearAlertas(movimiento.producto_id).catch((e) => console.error('Alertas de inventario:', e));
      console.log('✅ Movimiento completado exitosamente');
      return movimientoId;
    } catch (error) {
      console.error('❌ Error al registrar movimiento:', error);
      throw error;
    }
  }

  /**
   * Spec 127 — regresa productos de un ticket (devolución o ticket borrado) en UNA sola escritura:
   * existencias, lotes, movimientos y lo que mande el llamador en `junto` (caja, ticket). O quedan todos o ninguno.
   * Devuelve los ids de productos que ya no existen en el inventario (no se pudieron regresar).
   */
  async regresarAlInventario(
    items: { productoId: string; cantidad: number; lotes?: LoteTomado[] }[],
    opts: { motivo: string; observaciones: string; visitaId?: string },
    junto: Record<string, unknown> = {}
  ): Promise<string[]> {
    const usuarioId = await this.currentStaff.getStaffId();
    const updates: Record<string, unknown> = { ...junto };
    const noEncontrados: string[] = [];
    for (const item of items) {
      const ruta = `${this.productosPath}/${item.productoId}`;
      const producto = (await this.db.database.ref(ruta).once('value')).val() as Producto | null;
      if (!producto) {
        noEncontrados.push(item.productoId);
        continue;
      }
      const anterior = Number(producto.stock_actual) || 0;
      const id = this.db.createPushId();
      updates[`${ruta}/stock_actual`] = firebase.database.ServerValue.increment(item.cantidad);
      Object.assign(updates, await this.cambiosAlRegresarALotes(item.productoId, item.lotes));
      updates[`${this.movimientosPath}/${id}`] = omitUndefinedRtdb({
        id,
        tipo: 'entrada',
        producto_id: item.productoId,
        cantidad: item.cantidad,
        costo_unitario: 0,
        costo_total: 0,
        motivo: opts.motivo,
        observaciones: opts.observaciones,
        visitaId: opts.visitaId,
        usuario_responsable_id: usuarioId,
        cantidad_anterior: anterior,
        cantidad_nueva: anterior + item.cantidad,
        created_at: new Date().toISOString(),
      });
    }
    if (Object.keys(updates).length) await this.db.database.ref().update(updates);
    return noEncontrados;
  }

  /** Spec 156 — escrituras para sumar a cada lote lo que salió de él y refrescar la caducidad del producto. */
  private async cambiosAlRegresarALotes(
    productoId: string,
    tomados: LoteTomado[] | undefined
  ): Promise<Record<string, unknown>> {
    const updates: Record<string, unknown> = {};
    if (!tomados?.length) return updates;
    const lotes = (await this.leerLotes(productoId)).map((l) => {
      const regresa = tomados.filter((t) => t.id === l.id).reduce((s, t) => s + Number(t.cantidad), 0);
      if (!regresa) return l;
      updates[`${this.lotesPath}/${productoId}/${l.id}/cantidad_actual`] =
        firebase.database.ServerValue.increment(regresa);
      return { ...l, cantidad_actual: redondearCantidad(Number(l.cantidad_actual) + regresa) };
    });
    if (!Object.keys(updates).length) return updates;
    const prox = caducidadMasProxima(lotes);
    updates[`${this.productosPath}/${productoId}/fecha_caducidad`] = prox.fecha || null;
    updates[`${this.productosPath}/${productoId}/lote_actual`] = prox.lote || null;
    return updates;
  }

  /**
   * Spec 156 — como `aplicarEntradaUnaVez`, pero para los lotes: cada lote recuerda los regresos que ya
   * recibió, así terminar la devolución dos veces no lo suma doble.
   */
  private async regresarALotesUnaVez(
    movimientoId: string,
    productoId: string,
    tomados: LoteTomado[] | undefined
  ): Promise<void> {
    if (!tomados?.length) return;
    for (const t of tomados) {
      await this.db.database.ref(`${this.lotesPath}/${productoId}/${t.id}`).transaction((lote) => {
        if (!lote || lote.activo === false) return lote;
        const previos = (lote.regresosAplicados || {}) as Record<string, boolean>;
        if (previos[movimientoId]) return undefined;
        const ultimos = Object.keys(previos).sort().slice(-19);
        return {
          ...lote,
          cantidad_actual: redondearCantidad((Number(lote.cantidad_actual) || 0) + Number(t.cantidad)),
          regresosAplicados: Object.fromEntries([...ultimos, movimientoId].map((k) => [k, true])),
        };
      });
    }
    const prox = caducidadMasProxima(await this.leerLotes(productoId));
    await this.db.database
      .ref(`${this.productosPath}/${productoId}`)
      .update({ fecha_caducidad: prox.fecha || null, lote_actual: prox.lote || null });
  }

  /**
   * Spec 132 — regresa producto de una devolución UNA sola vez, aunque la terminen dos equipos o se
   * reintente: el producto recuerda los últimos regresos aplicados (`regresosAplicados`).
   * `false` si el producto ya no existe.
   */
  async aplicarEntradaUnaVez(movimientoId: string, e: EntradaPendiente): Promise<boolean> {
    const cantidad = Number(e.cantidad) || 0;
    const tx = await this.db.database.ref(`${this.productosPath}/${e.productoId}`).transaction((p) => {
      if (!p) return p;
      const previos = (p.regresosAplicados || {}) as Record<string, boolean>;
      if (previos[movimientoId]) return undefined;
      const ultimos = Object.keys(previos).sort().slice(-19);
      return {
        ...p,
        stock_actual: (Number(p.stock_actual) || 0) + cantidad,
        regresosAplicados: Object.fromEntries([...ultimos, movimientoId].map((k) => [k, true])),
      };
    });
    if (!tx.snapshot.exists()) return false;
    await this.regresarALotesUnaVez(movimientoId, e.productoId, e.lotes);
    const nueva = Number(tx.snapshot.val().stock_actual) || 0;
    const movimiento = omitUndefinedRtdb({
      id: movimientoId,
      tipo: 'entrada',
      producto_id: e.productoId,
      cantidad,
      costo_unitario: 0,
      costo_total: 0,
      motivo: e.motivo,
      observaciones: e.observaciones,
      visitaId: e.visitaId,
      usuario_responsable_id: e.usuario_responsable_id,
      cantidad_anterior: nueva - cantidad,
      cantidad_nueva: nueva,
      created_at: e.created_at,
    });
    await this.db.database
      .ref(`${this.movimientosPath}/${movimientoId}`)
      .transaction((actual) => (actual ? undefined : movimiento));
    return true;
  }

  // ==================== ALMACÉN DEL DÍA A DÍA (spec 146) ====================

  /**
   * «Llegó mercancía» de varios productos en UNA sola escritura (existencias, lotes, caducidad y movimientos).
   * O quedan todos o ninguno, así repetir tras un error no duplica.
   */
  async registrarEntradaVarios(
    lineas: LineaEntrada[],
    datos: { proveedorId?: string; factura?: string } = {}
  ): Promise<EntradaGuardada> {
    const usuarioId = await this.currentStaff.getStaffId();
    const ahora = new Date().toISOString();
    const factura = datos.factura?.trim() || undefined;
    const updates: Record<string, unknown> = {};
    const guardada: EntradaGuardada = { lineas: [] };

    for (const linea of lineas) {
      const cantidad = redondearCantidad(linea.cantidad);
      if (cantidad <= 0) throw new ErrorDeDato('Revisa las cantidades: deben ser mayores a cero');

      const productoId = linea.productoId || this.db.createPushId();
      const ruta = `${this.productosPath}/${productoId}`;
      const movimientoId = this.db.createPushId();
      const caducidad = linea.caducidad || '';
      const numeroLote = linea.lote?.trim() || '';
      const loteId = caducidad || numeroLote ? this.db.createPushId() : undefined;
      const lote =
        loteId &&
        this.nuevoLote(
          productoId,
          loteId,
          cantidad,
          {
            lote_numero: numeroLote,
            lote_fecha_caducidad: caducidad,
            proveedor_id: datos.proveedorId,
            numero_factura: factura,
          },
          ahora,
          movimientoId
        );
      let anterior = 0;
      let costo = Number(linea.costoUnitario) || 0;
      let previo: Producto | null = null;

      if (linea.nuevo) {
        updates[ruta] = {
          ...this.productoSinPrecio(linea.nuevo, ahora),
          id: productoId,
          stock_actual: cantidad,
          ...(caducidad ? { fecha_caducidad: caducidad } : {}),
          ...(caducidad && numeroLote ? { lote_actual: numeroLote } : {}),
        };
      } else {
        previo = (await this.db.database.ref(ruta).once('value')).val() as Producto | null;
        if (!previo) throw new ErrorDeDato('Ese producto ya no está en el inventario');
        anterior = Number(previo.stock_actual) || 0;
        costo = linea.costoUnitario ?? (Number(previo.precio_compra) || 0);
        updates[`${ruta}/stock_actual`] = firebase.database.ServerValue.increment(cantidad);
        updates[`${ruta}/updated_at`] = ahora;
        if (lote) {
          const prox = caducidadMasProxima([...(await this.leerLotes(productoId)), lote]);
          // Lo que ya había sin lote también cuenta: si caduca antes, su fecha sigue mandando.
          const fecha = caducidadAlRecibir(previo.fecha_caducidad, anterior, prox.fecha);
          if (fecha && fecha !== previo.fecha_caducidad) {
            updates[`${ruta}/fecha_caducidad`] = fecha;
            updates[`${ruta}/lote_actual`] = prox.lote || null;
          }
        }
      }

      if (loteId) updates[`${this.lotesPath}/${productoId}/${loteId}`] = lote;
      updates[`${this.movimientosPath}/${movimientoId}`] = omitUndefinedRtdb({
        id: movimientoId,
        tipo: 'entrada',
        producto_id: productoId,
        cantidad,
        costo_unitario: costo,
        costo_total: Math.round(costo * cantidad * 100) / 100,
        motivo: 'Llegó mercancía',
        observaciones: '',
        lote_numero: numeroLote || undefined,
        fecha_caducidad: caducidad || undefined,
        proveedor_id: datos.proveedorId || undefined,
        numero_factura: factura,
        usuario_responsable_id: usuarioId,
        cantidad_anterior: anterior,
        cantidad_nueva: redondearCantidad(anterior + cantidad),
        created_at: ahora,
      });
      guardada.lineas.push({
        productoId,
        cantidad,
        nuevo: !!linea.nuevo,
        loteId,
        caducidadAnterior: previo?.fecha_caducidad || null,
        loteAnterior: previo?.lote_actual || null,
      });
    }

    if (guardada.lineas.length) await this.db.database.ref().update(updates);
    return guardada;
  }

  private productoSinPrecio(
    nuevo: { nombre: string; categoria: CategoriaProducto; codigo?: string },
    ahora: string
  ): Omit<Producto, 'id'> {
    const preset = presetProductoPorCategoria(nuevo.categoria);
    return {
      codigo_barras: nuevo.codigo?.trim() || generarCodigoInternoProducto(nuevo.categoria),
      nombre: nuevo.nombre.trim(),
      descripcion: '',
      categoria: nuevo.categoria,
      subcategoria: '',
      marca: 'S/M',
      presentacion: '',
      unidad_medida: 'unidad',
      stock_actual: 0,
      stock_minimo: 1,
      stock_maximo: 50,
      punto_reorden: 2,
      ubicacion_almacen: '',
      requiere_refrigeracion: preset.requiere_refrigeracion,
      fecha_caducidad_alerta_dias: preset.fecha_caducidad_alerta_dias,
      precio_compra: 0,
      precio_venta: 0,
      margen_ganancia: 0,
      iva_aplicable: true,
      tasa_iva: 16,
      proveedor_principal_id: '',
      proveedores_alternos: [],
      requiere_receta: false,
      controlado: false,
      falta_precio: true,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    };
  }

  /** Quita lo que acaba de entrar. Si ya salió algo de eso, no toca nada y lo dice. */
  async deshacerEntrada(entrada: EntradaGuardada): Promise<void> {
    const usuarioId = await this.currentStaff.getStaffId();
    const ahora = new Date().toISOString();
    const updates: Record<string, unknown> = {};
    for (const linea of entrada.lineas) {
      const ruta = `${this.productosPath}/${linea.productoId}`;
      const producto = (await this.db.database.ref(ruta).once('value')).val() as Producto | null;
      const anterior = Number(producto?.stock_actual) || 0;
      const lote = linea.loteId
        ? (await this.leerLotes(linea.productoId)).find((l) => l.id === linea.loteId)
        : undefined;
      if (!producto || anterior < linea.cantidad || (linea.loteId && lote?.cantidad_actual !== linea.cantidad)) {
        throw new ErrorDeDato(`Ya salió parte de ${producto?.nombre || 'lo que llegó'}. Corrígelo en Contar.`);
      }
      const quedan = redondearCantidad(anterior - linea.cantidad);
      updates[`${ruta}/stock_actual`] = firebase.database.ServerValue.increment(-linea.cantidad);
      updates[`${ruta}/fecha_caducidad`] = linea.caducidadAnterior;
      updates[`${ruta}/lote_actual`] = linea.loteAnterior;
      updates[`${ruta}/updated_at`] = ahora;
      if (linea.nuevo) updates[`${ruta}/activo`] = false;
      if (linea.loteId) {
        updates[`${this.lotesPath}/${linea.productoId}/${linea.loteId}/activo`] = false;
        updates[`${this.lotesPath}/${linea.productoId}/${linea.loteId}/cantidad_actual`] = 0;
      }
      const id = this.db.createPushId();
      updates[`${this.movimientosPath}/${id}`] = {
        id,
        tipo: 'ajuste',
        producto_id: linea.productoId,
        cantidad: quedan,
        costo_unitario: 0,
        costo_total: 0,
        motivo: 'Se deshizo una entrada',
        observaciones: '',
        usuario_responsable_id: usuarioId,
        cantidad_anterior: anterior,
        cantidad_nueva: quedan,
        created_at: ahora,
      };
    }
    if (Object.keys(updates).length) await this.db.database.ref().update(updates);
  }

  /** Cambia (o quita, con `null`) la caducidad de lo que sale primero, también en su lote. */
  async cambiarCaducidad(productoId: string, fecha: string | null): Promise<void> {
    const ruta = `${this.productosPath}/${productoId}`;
    const lotes = await this.leerLotes(productoId);
    const [primero] = ordenFefo(lotes);
    const updates: Record<string, unknown> = { [`${ruta}/updated_at`]: new Date().toISOString() };
    let proxima = { fecha: fecha || '', lote: '' };
    if (primero) {
      updates[`${this.lotesPath}/${productoId}/${primero.id}/fecha_caducidad`] = fecha || '';
      proxima = caducidadMasProxima(
        lotes.map((l) => (l.id === primero.id ? { ...l, fecha_caducidad: fecha || '' } : l))
      );
    }
    updates[`${ruta}/fecha_caducidad`] = proxima.fecha || null;
    updates[`${ruta}/lote_actual`] = proxima.lote || null;
    await this.db.database.ref().update(updates);
  }

  async vincularMovimientoACaja(movimientoId: string, cajaMovimientoId: string): Promise<void> {
    await this.db.object(`${this.movimientosPath}/${movimientoId}`).update({
      cajaMovimientoId,
    });
  }

  getMovimientosPorProducto(productoId: string): Observable<Movimiento[]> {
    return this.db
      .list<Movimiento>(this.movimientosPath)
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes
            .map((c) => ({ id: c.payload.key, ...c.payload.val() }))
            .filter((m) => m.producto_id === productoId)
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        )
      );
  }

  /** Spec 022 — salidas ligadas a un historial clínico. */
  getMovimientosPorHistorial(historialId: string): Observable<Movimiento[]> {
    if (!historialId) {
      return of([]);
    }
    return this.db
      .list<Movimiento>(this.movimientosPath, (ref) => ref.orderByChild('historial_clinico_id').equalTo(historialId))
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes
            .map((c) => ({ id: c.payload.key!, ...(c.payload.val() as Movimiento) }))
            .filter((m) => m.tipo === 'salida' || m.tipo === 'merma')
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        )
      );
  }

  /** Suma costo_total de salidas de un historial (sugerencia costoAsociado). */
  sumarCostoConsumos(movimientos: Movimiento[]): number {
    return Math.round((movimientos || []).reduce((acc, m) => acc + (Number(m.costo_total) || 0), 0) * 100) / 100;
  }

  getTodosLosMovimientos(): Observable<Movimiento[]> {
    return this.db
      .list<Movimiento>(this.movimientosPath)
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes
            .map((c) => ({ id: c.payload.key, ...c.payload.val() }))
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        )
      );
  }

  // ==================== PROVEEDORES ====================

  /** Solo proveedores activos (selects de producto/OC y listado admin). Borrados = activo:false. */
  getProveedores(): Observable<Proveedor[]> {
    return this.db
      .list<Proveedor>(this.proveedoresPath)
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes
            .map((c) => ({ id: c.payload.key, ...c.payload.val() }))
            .filter((p) => p.activo !== false)
            .sort((a, b) => String(a.nombre_comercial || '').localeCompare(String(b.nombre_comercial || '')))
        )
      );
  }

  async crearProveedor(proveedorData: ProveedorFormData): Promise<string> {
    try {
      console.log('🔄 Creando proveedor:', proveedorData.nombre_comercial);

      const timestamp = new Date().toISOString();

      const proveedor: Proveedor = {
        productos_suministra: [],
        calificacion: 5,
        // Spec 155: lo elegido en la ventana manda (antes se guardaba vacío y con 5 estrellas).
        ...proveedorData,
        activo: true,
        created_at: timestamp,
        updated_at: timestamp,
      };

      // Spec 140 — campos opcionales sin valor no viajan (Firebase rechaza `undefined`).
      const ref = await this.db
        .list<Proveedor>(this.proveedoresPath)
        .push(omitUndefinedRtdb(proveedor as unknown as Record<string, unknown>) as unknown as Proveedor);
      await stampRtdbIdAfterPush(this.db, this.proveedoresPath, ref.key);
      console.log('✅ Proveedor creado con ID:', ref.key);
      return ref.key!;
    } catch (error) {
      console.error('❌ Error al crear proveedor:', error);
      throw error;
    }
  }

  actualizarProveedor(id: string, cambios: Partial<Proveedor>): Promise<void> {
    return this.db
      .object<Proveedor>(`${this.proveedoresPath}/${id}`)
      .update(
        omitUndefinedRtdb({ ...cambios, updated_at: new Date().toISOString() } as Record<
          string,
          unknown
        >) as Partial<Proveedor>
      );
  }

  // ==================== ALERTAS ====================

  private async verificarYCrearAlertas(productoId: string): Promise<void> {
    try {
      const producto = await firstValueFrom(this.getProductoById(productoId));
      if (!producto) return;

      console.log('🔔 Verificando alertas para:', producto.nombre);

      // Alerta de stock bajo (2026-10-26: solo mercancía con mínimo definido)
      if (requiereAlertaStockBajo(producto)) {
        await this.crearAlerta({
          tipo: 'stock_bajo',
          prioridad: producto.stock_actual === 0 ? 'critica' : 'alta',
          producto_id: productoId,
          producto_nombre: producto.nombre,
          mensaje: `Stock bajo: ${producto.nombre} (${producto.stock_actual} ${producto.unidad_medida})`,
          fecha_alerta: new Date().toISOString(),
          estado: 'pendiente',
          created_at: new Date().toISOString(),
        });
        console.log('⚠️ Alerta de stock bajo creada');
      }

      // Alerta de punto de reorden
      if (requiereAlertaReorden(producto)) {
        await this.crearAlerta({
          tipo: 'punto_reorden',
          prioridad: 'media',
          producto_id: productoId,
          producto_nombre: producto.nombre,
          mensaje: `Punto de reorden alcanzado: ${producto.nombre} (Stock: ${producto.stock_actual})`,
          fecha_alerta: new Date().toISOString(),
          estado: 'pendiente',
          created_at: new Date().toISOString(),
        });
        console.log('⚠️ Alerta de punto de reorden creada');
      }
    } catch (error) {
      console.error('❌ Error al verificar alertas:', error);
    }
  }

  private async crearAlerta(alerta: Alerta): Promise<void> {
    try {
      // Verificar si ya existe alerta similar pendiente
      const alertas = await firstValueFrom(this.getAlertas());
      const existe = alertas.some(
        (a) => a.producto_id === alerta.producto_id && a.tipo === alerta.tipo && a.estado === 'pendiente'
      );

      if (!existe) {
        await this.db.list(this.alertasPath).push(alerta);
        console.log('✅ Alerta creada');
      } else {
        console.log('ℹ️ Ya existe una alerta similar pendiente');
      }
    } catch (error) {
      console.error('❌ Error al crear alerta:', error);
    }
  }

  getAlertas(): Observable<Alerta[]> {
    return this.db
      .list<Alerta>(this.alertasPath)
      .snapshotChanges()
      .pipe(
        map((changes) => {
          const alertas = changes
            .map((c) => ({ id: c.payload.key, ...c.payload.val() }))
            .filter((a) => a.estado !== 'resuelta' && a.estado !== 'ignorada')
            .sort((a, b) => {
              const prioridades = { critica: 4, alta: 3, media: 2, baja: 1 };
              return prioridades[b.prioridad] - prioridades[a.prioridad];
            });

          console.log(`🔔 ${alertas.length} alertas activas`);
          return alertas;
        })
      );
  }

  /**
   * 2026-10-26 — alertas que todavía cuentan: el producto sigue cumpliendo la regla
   * (mercancía con mínimo definido; caducidad con stock). Las guardadas que ya no aplican
   * se quedan en la base, pero no se muestran ni cuentan.
   */
  getAlertasVigentes(): Observable<Alerta[]> {
    return combineLatest([this.getAlertas(), this.getProductos()]).pipe(
      map(([alertas, productos]) => {
        const porId = new Map(productos.filter((p) => !!p.id).map((p) => [p.id as string, p]));
        return alertas.filter((a) => alertaSigueVigente(a, porId.get(a.producto_id)));
      })
    );
  }

  resolverAlerta(alertaId: string): Promise<void> {
    return this.db.object(`${this.alertasPath}/${alertaId}`).update({
      estado: 'resuelta',
      fecha_resolucion: new Date().toISOString(),
    });
  }

  // ==================== ESTADÍSTICAS ====================

  async getEstadisticas(): Promise<EstadisticasInventario> {
    try {
      console.log('📊 Calculando estadísticas...');
      const productos = await firstValueFrom(this.getProductos());
      const activos = productos.filter((p) => p.activo !== false && (p.stock_actual || 0) > 0);
      const invertido = activos.reduce(
        (sum, p) => sum + (Number(p.stock_actual) || 0) * (Number(p.precio_compra) || 0),
        0
      );
      const valorVenta = activos.reduce(
        (sum, p) => sum + (Number(p.stock_actual) || 0) * (Number(p.precio_venta) || 0),
        0
      );

      const stats: EstadisticasInventario = {
        total_productos: productos.filter((p) => p.activo !== false).length,
        valor_total_inventario: invertido,
        invertido_costo: invertido,
        valor_precio_venta: valorVenta,
        margen_potencial: valorVenta - invertido,
        productos_bajo_stock: productos.filter((p) => requiereAlertaStockBajo(p)).length,
        productos_por_caducar: 0,
        productos_caducados: 0,
        productos_sin_movimiento_30dias: 0,
        categorias_resumen: [],
      };

      // Resumen por categorías (a costo)
      const categorias = [...new Set(productos.filter((p) => p.activo !== false).map((p) => p.categoria))];
      stats.categorias_resumen = categorias.map((cat) => ({
        categoria: cat,
        cantidad_productos: productos.filter((p) => p.activo !== false && p.categoria === cat).length,
        valor_total: productos
          .filter((p) => p.activo !== false && p.categoria === cat && (p.stock_actual || 0) > 0)
          .reduce((sum, p) => sum + (p.stock_actual || 0) * (p.precio_compra || 0), 0),
      }));

      console.log('✅ Estadísticas calculadas');
      return stats;
    } catch (error) {
      console.error('❌ Error al calcular estadísticas:', error);
      throw error;
    }
  }

  // ==================== ÓRDENES DE COMPRA ====================

  getOrdenesCompra(): Observable<OrdenCompra[]> {
    return this.db
      .list<OrdenCompra>('Katzen/Inventario/OrdenesCompra')
      .snapshotChanges()
      .pipe(
        map((changes) =>
          changes.map((c) => ({
            id: c.payload.key!,
            ...(c.payload.val() as OrdenCompra),
          }))
        )
      );
  }

  async crearOrdenCompra(ordenData: any): Promise<void> {
    const folio = `OC-${Date.now()}`;
    const usuarioId = await this.currentStaff.getStaffId();
    const orden: OrdenCompra = {
      folio,
      proveedor_id: ordenData.proveedor_id,
      fecha_orden: ordenData.fecha_orden,
      fecha_entrega_esperada: ordenData.fecha_entrega_esperada,
      estado: 'borrador',
      items: ordenData.productos,
      subtotal: ordenData.subtotal,
      iva: ordenData.impuestos,
      total: ordenData.total,
      forma_pago: 'contado',
      pagada: false,
      usuario_solicita_id: usuarioId,
      observaciones: ordenData.observaciones,
      created_at: new Date().toISOString(),
    };

    const ref = await this.db
      .list('Katzen/Inventario/OrdenesCompra')
      .push(omitUndefinedRtdb(orden as unknown as Record<string, unknown>));
    if (ref.key) {
      await this.db.object(`Katzen/Inventario/OrdenesCompra/${ref.key}`).update({ id: ref.key });
    }
  }

  /**
   * Spec 140 — primero entran las existencias (con su lote y caducidad) y al final se marca la orden.
   * Antes se marcaba recibida antes de sumar: si algo fallaba, la orden decía «recibida» sin existencias.
   */
  async recibirOrdenCompra(
    ordenId: string,
    productos: {
      producto_id: string;
      cantidad_a_recibir: number;
      lote_numero?: string;
      lote_fecha_caducidad?: unknown;
    }[],
    observaciones: string
  ): Promise<void> {
    const ordenRef = this.db.object(`Katzen/Inventario/OrdenesCompra/${ordenId}`);
    const orden = await firstValueFrom(ordenRef.valueChanges() as Observable<OrdenCompra>);
    if (!orden) throw new Error('No se encontró la orden de compra');

    const items = (orden.items || []).map((i) => ({ ...i, cantidad_recibida: Number(i.cantidad_recibida) || 0 }));
    for (const p of productos) {
      const qty = redondearCantidad(Number(p.cantidad_a_recibir) || 0);
      if (qty <= 0) continue;
      const item = items.find((i) => i.producto_id === p.producto_id);
      await this.registrarEntrada(
        p.producto_id,
        qty,
        item?.precio_unitario || 0,
        `Recepción de orden ${orden.folio}. ${observaciones || ''}`.trim(),
        ordenId,
        undefined,
        {
          lote_numero: p.lote_numero,
          lote_fecha_caducidad: p.lote_fecha_caducidad,
          proveedor_id: orden.proveedor_id,
        }
      );
      if (item) item.cantidad_recibida = redondearCantidad(item.cantidad_recibida + qty);
    }

    const todoRecibido = items.every((i) => i.cantidad_recibida >= i.cantidad_solicitada);
    const algoRecibido = items.some((i) => i.cantidad_recibida > 0);
    await ordenRef.update({
      items,
      estado: todoRecibido ? 'recibida' : algoRecibido ? 'parcial' : orden.estado,
      fecha_entrega_real: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    // Revisar alertas no detiene a quien recibe.
    void this.generarAlertasAutomaticas().catch((e) => console.error('Alertas tras recibir orden:', e));
  }

  async cancelarOrdenCompra(ordenId: string): Promise<void> {
    await this.db.object(`Katzen/Inventario/OrdenesCompra/${ordenId}`).update({
      estado: 'cancelada',
      updated_at: new Date().toISOString(),
    });
  }

  /** Spec 022 Fase E — vincular egreso de caja a la OC (aditivo). */
  async vincularOrdenACaja(ordenId: string, cajaMovimientoId: string, marcarPagada = true): Promise<void> {
    const patch: Record<string, unknown> = {
      cajaMovimientoId,
      updated_at: new Date().toISOString(),
    };
    if (marcarPagada) {
      patch['pagada'] = true;
    }
    await this.db.object(`Katzen/Inventario/OrdenesCompra/${ordenId}`).update(patch);
  }

  async eliminarProveedor(proveedorId: string): Promise<void> {
    await this.db.object(`Katzen/Inventario/Proveedores/${proveedorId}`).update({
      activo: false,
      updated_at: new Date().toISOString(),
    });
  }

  // ==================== ALERTAS AUTOMÁTICAS ====================

  async generarAlertasAutomaticas(): Promise<void> {
    const productos = await firstValueFrom(this.getProductos());
    const ahora = new Date().toISOString();

    for (const producto of productos) {
      if (!producto.id) continue;

      if (requiereAlertaStockBajo(producto)) {
        const prioridad =
          producto.stock_actual === 0
            ? 'critica'
            : producto.stock_actual < producto.stock_minimo / 2
              ? 'alta'
              : 'media';

        await this.crearAlerta({
          tipo: 'stock_bajo',
          prioridad,
          producto_id: producto.id,
          producto_nombre: producto.nombre,
          mensaje: `Stock bajo: ${producto.nombre} (${producto.stock_actual} ${producto.unidad_medida})`,
          fecha_alerta: ahora,
          estado: 'pendiente',
          created_at: ahora,
        });
      }

      if (requiereAlertaReorden(producto)) {
        await this.crearAlerta({
          tipo: 'punto_reorden',
          prioridad: 'media',
          producto_id: producto.id,
          producto_nombre: producto.nombre,
          mensaje: `Punto de reorden alcanzado: ${producto.nombre}`,
          fecha_alerta: ahora,
          estado: 'pendiente',
          created_at: ahora,
        });
      }

      if (producto.fecha_caducidad && producto.activo !== false && (Number(producto.stock_actual) || 0) > 0) {
        const fechaCaducidad = new Date(producto.fecha_caducidad);
        const hoy = new Date();
        const diasRestantes = Math.floor((fechaCaducidad.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));

        if (diasRestantes <= 0) {
          await this.crearAlerta({
            tipo: 'caducado',
            prioridad: 'critica',
            producto_id: producto.id,
            producto_nombre: producto.nombre,
            mensaje: `Producto caducado: ${producto.nombre}`,
            fecha_alerta: ahora,
            estado: 'pendiente',
            created_at: ahora,
          });
        } else if (diasRestantes <= producto.fecha_caducidad_alerta_dias) {
          const prioridad = diasRestantes <= 7 ? 'alta' : diasRestantes <= 15 ? 'media' : 'baja';
          await this.crearAlerta({
            tipo: 'por_caducar',
            prioridad,
            producto_id: producto.id,
            producto_nombre: producto.nombre,
            mensaje: `Producto por caducar en ${diasRestantes} días: ${producto.nombre}`,
            fecha_alerta: ahora,
            estado: 'pendiente',
            created_at: ahora,
          });
        }
      }
    }
  }
}
