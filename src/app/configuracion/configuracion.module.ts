import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SharedModule } from '../shared/shared.module';
import { ConfiguracionRoutingModule } from './configuracion-routing.module';
import { ConfiguracionComponent } from './configuracion.component';
import { DiagnosticoComponent } from './diagnostico/diagnostico.component';
import { RouterModule } from '@angular/router';

@NgModule({
  declarations: [ConfiguracionComponent, DiagnosticoComponent],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ConfiguracionRoutingModule,
    SharedModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    RouterModule,
  ],
})
export class ConfiguracionModule {}
