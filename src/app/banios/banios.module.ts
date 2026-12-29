import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

// Angular Material
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { KatzenDateModule } from '../shared/datepicker/katzen-date-adapter';
import { MatDialogModule } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatChipsModule } from '@angular/material/chips';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

// Componentes
import { BaniosComponent } from './banios.component';
import { AsignarPeluqueraDialogComponent } from './asignar-peluquera-dialog.component';
import { BanioRapidoComponent } from './banio-rapido.component';
import { BanioDetalleComponent } from './banio-detalle.component';
import { BanioDialogModule } from './banio-dialog.module';

// Servicios
import { BaniosService } from './banios.service';

// Rutas
import { baniosRoutes } from './banios-routing.module';
import { SharedModule } from '../shared/shared.module';
import { ClientesDialogModule } from '../clientes/clientes-dialog.module';
import { PacienteAdminDialogModule } from '../pacientes-admin/paciente-admin-dialog.module';
import { CajaDialogModule } from '../finanzas/caja-dialog.module';
import { VisitasDialogModule } from '../visitas/visitas-dialog.module';

@NgModule({
  declarations: [BaniosComponent, AsignarPeluqueraDialogComponent, BanioDetalleComponent, BanioRapidoComponent],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    RouterModule.forChild(baniosRoutes),
    BanioDialogModule,
    CajaDialogModule,
    VisitasDialogModule,
    ClientesDialogModule,
    PacienteAdminDialogModule,

    // Angular Material
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    KatzenDateModule,
    MatDialogModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatChipsModule,
    MatCheckboxModule,
    MatSlideToggleModule,
    SharedModule,
  ],
  providers: [BaniosService],
})
export class BaniosModule {}
