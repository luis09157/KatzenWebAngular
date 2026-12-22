import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';
import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { environment } from './environments/environment';

// Spec 125: en producción no se imprime nada de diagnóstico en la consola del navegador
// (había 172 console.log, varios con datos de clientes y mascotas). Errores y avisos se quedan.
if (environment.production) {
  // eslint-disable-next-line no-console
  console.log = () => undefined;
  // eslint-disable-next-line no-console
  console.debug = () => undefined;
}

// Registrar el locale español
registerLocaleData(localeEs);

platformBrowserDynamic()
  .bootstrapModule(AppModule, {
    providers: [{ provide: 'LOCALE_ID', useValue: 'es-ES' }],
  })
  .catch((err) => console.error(err));
