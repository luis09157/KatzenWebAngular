import { Component, OnInit, Inject, ViewEncapsulation} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { InventarioService } from '../inventario.service';
import { Movimiento, Producto } from '../../shared/inventario.models';
import { ErrorMessagesService } from '../../core/error-messages.service';
import { AvisosService } from '../../core/avisos/avisos.service';

@Component({
  selector: 'app-producto-movimientos-dialog',
  templateUrl: './producto-movimientos-dialog.component.html',
  styleUrls: ['./producto-movimientos-dialog.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class ProductoMovimientosDialogComponent implements OnInit {
  movimientos: Movimiento[] = [];
  loading = true;
  producto: Producto;

  // Filtros
  filtroTipo = 'todos';
  
  displayedColumns: string[] = [
    'fecha',
    'tipo',
    'cantidad',
    'cantidad_anterior',
    'cantidad_nueva',
    'motivo'
  ];

  tiposMovimiento = [
    { valor: 'todos', etiqueta: 'Todos' },
    { valor: 'entrada', etiqueta: 'Entradas' },
    { valor: 'salida', etiqueta: 'Salidas' },
    { valor: 'merma', etiqueta: 'Mermas' },
    { valor: 'ajuste', etiqueta: 'Ajustes' }
  ];

  constructor(
    private avisos: AvisosService,
    @Inject(MAT_DIALOG_DATA) public data: { producto: Producto },
    private dialogRef: MatDialogRef<ProductoMovimientosDialogComponent>,
    private inventarioService: InventarioService,
    private errorMessages: ErrorMessagesService
  ) {
    this.producto = data.producto;
  }

  ngOnInit(): void {
    this.cargarMovimientos();
  }

  cargarMovimientos(): void {
    if (!this.producto.id) return;

    this.loading = true;
    this.inventarioService.getMovimientosPorProducto(this.producto.id).subscribe({
      next: (movimientos) => {
        this.movimientos = movimientos;
        this.loading = false;
      },
      error: (error) => {
        this.movimientos = [];
        this.loading = false;
        void this.avisos.error(error, 'cargar movimientos producto');
      }
    });
  }

  get movimientosFiltrados(): Movimiento[] {
    if (this.filtroTipo === 'todos') {
      return this.movimientos;
    }
    return this.movimientos.filter(m => m.tipo === this.filtroTipo);
  }

  getTipoColor(tipo: string): string {
    const colores: {[key: string]: string} = {
      'entrada': '#4caf50',
      'salida': '#f44336',
      'merma': '#e65100',
      'ajuste': '#ff9800'
    };
    return colores[tipo] || '#757575';
  }

  getTipoIcono(tipo: string): string {
    const iconos: {[key: string]: string} = {
      'entrada': 'arrow_downward',
      'salida': 'arrow_upward',
      'merma': 'report',
      'ajuste': 'tune'
    };
    return iconos[tipo] || 'help';
  }

  getTipoTexto(tipo: string): string {
    const textos: {[key: string]: string} = {
      'entrada': 'Entrada',
      'salida': 'Salida',
      'merma': 'Merma',
      'ajuste': 'Ajuste'
    };
    return textos[tipo] || tipo;
  }

  formatearFecha(fecha: string): string {
    const date = new Date(fecha);
    return date.toLocaleString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  getEstadisticas() {
    const entradas = this.movimientos.filter(m => m.tipo === 'entrada');
    const salidas = this.movimientos.filter(m => m.tipo === 'salida' || m.tipo === 'merma');
    const ajustes = this.movimientos.filter(m => m.tipo === 'ajuste');

    const totalEntradas = entradas.reduce((sum, m) => sum + m.cantidad, 0);
    const totalSalidas = salidas.reduce((sum, m) => sum + m.cantidad, 0);
    const totalAjustes = ajustes.reduce((sum, m) => sum + m.cantidad, 0);

    return {
      totalMovimientos: this.movimientos.length,
      entradas: {
        cantidad: entradas.length,
        unidades: totalEntradas
      },
      salidas: {
        cantidad: salidas.length,
        unidades: totalSalidas
      },
      ajustes: {
        cantidad: ajustes.length,
        unidades: totalAjustes
      }
    };
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}

