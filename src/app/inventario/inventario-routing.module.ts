import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { InventarioInicioComponent } from './almacen/inventario-inicio.component';
import { ProductosComponent } from './productos/productos.component';
import { MovimientosComponent } from './movimientos/movimientos.component';
import { ProveedoresComponent } from './proveedores/proveedores.component';
import { OrdenesComponent } from './ordenes/ordenes.component';
import { AlertasComponent } from './alertas/alertas.component';
import { ReportesComponent } from './reportes/reportes.component';
import { ConteoComponent } from './conteo/conteo.component';
import { RecibirComponent } from './almacen/recibir.component';
import { inventarioAdminGuard } from './almacen/inventario-admin.guard';

const routes: Routes = [
  { path: '', component: InventarioInicioComponent },
  { path: 'recibir', component: RecibirComponent, canDeactivate: [(c: RecibirComponent) => c.puedeSalir()] },
  // Spec 136
  { path: 'conteo', component: ConteoComponent },
  {
    path: '',
    canActivateChild: [inventarioAdminGuard],
    children: [
      { path: 'productos', component: ProductosComponent },
      { path: 'movimientos', component: MovimientosComponent },
      { path: 'proveedores', component: ProveedoresComponent },
      { path: 'ordenes', component: OrdenesComponent },
      { path: 'alertas', component: AlertasComponent },
      { path: 'reportes', component: ReportesComponent },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class InventarioRoutingModule {}
