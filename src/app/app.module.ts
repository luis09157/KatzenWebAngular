import { NgModule, APP_INITIALIZER, ErrorHandler } from '@angular/core';
import { ErrorGlobalHandler } from './core/diagnostico/error-global.handler';
import { BrowserModule } from '@angular/platform-browser';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { CoreModule } from './core/core.module';
import { SharedModule } from './shared/shared.module';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { AngularFireModule } from '@angular/fire/compat';
import { AngularFireAuthModule } from '@angular/fire/compat/auth';
import { AngularFireStorageModule } from '@angular/fire/compat/storage';
import { AngularFireDatabaseModule } from '@angular/fire/compat/database';
import { AngularFireFunctionsModule } from '@angular/fire/compat/functions';
import { environment } from '../environments/environment';
import { connectRtdbEmulatorIfEnabled } from './core/firebase-emulator';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { LayoutsModule } from './layouts/layouts.module';
import { LandingModule } from './landing/landing.module';
import { PrivacidadModule } from './landing/privacidad/privacidad.module';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { MatPaginatorIntl } from '@angular/material/paginator';
import { PaginatorEs } from './core/paginator-es';

@NgModule({
  declarations: [
    AppComponent
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    BrowserAnimationsModule,
    MatProgressSpinnerModule,
    AngularFireModule.initializeApp(environment.firebase),
    AngularFireAuthModule,
    AngularFireStorageModule,
    AngularFireDatabaseModule,
    AngularFireFunctionsModule,
    // DashboardModule ya no se importa aquí: Hoy se carga por ruta (antes iba entero en la carga inicial).
    LayoutsModule,
    LandingModule,
    PrivacidadModule
  ],
  providers: [
    {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: () => () => connectRtdbEmulatorIfEnabled()
    },
    provideAnimationsAsync(),
    // Spec 134 — errores y uso del panel (Configuración → Diagnóstico).
    { provide: ErrorHandler, useClass: ErrorGlobalHandler },

    // Paginador en español en todas las tablas (Etapa A, 2026-10-27).
    { provide: MatPaginatorIntl, useClass: PaginatorEs },
  ],
  bootstrap: [AppComponent]
})
export class AppModule {
  constructor() {
    connectRtdbEmulatorIfEnabled();
  }
}