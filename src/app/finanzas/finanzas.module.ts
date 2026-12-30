import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../shared/shared.module';
import { FinanzasRoutingModule } from './finanzas-routing.module';
import { FinanzasComponent } from './finanzas.component';
import { CajaDialogModule } from './caja-dialog.module';
import { PlantillaCostoDialogComponent } from './plantilla-costo-dialog.component';

import { EquipoComponent } from './equipo/equipo.component';
import { EquipoDialogComponent } from './equipo/equipo-dialog.component';
import { AnaliticasComponent } from './analiticas/analiticas.component';
import { HistorialTicketsComponent } from './analiticas/historial-tickets.component';
import { CuentaArribaDirective } from './analiticas/cuenta-arriba.directive';
import { DomiciliosAdminModule } from '../domicilios/domicilios-admin.module';

@NgModule({
  declarations: [
    FinanzasComponent,
    PlantillaCostoDialogComponent,
    EquipoComponent,
    EquipoDialogComponent,
    AnaliticasComponent,
    CuentaArribaDirective,
    HistorialTicketsComponent,
  ],
  imports: [
    DomiciliosAdminModule,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    FinanzasRoutingModule,
    RouterModule,
    SharedModule,
    CajaDialogModule,
    MatTableModule,
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatTabsModule,
  ],
})
export class FinanzasModule {}
