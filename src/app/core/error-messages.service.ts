import { Injectable } from '@angular/core';

/**
 * Mensajes de error amigables para el usuario.
 * Mapea códigos de Firebase y errores genéricos sin romper flujos existentes.
 */
@Injectable({
  providedIn: 'root',
})
export class ErrorMessagesService {
  private static readonly STORAGE_MESSAGES: Record<string, string> = {
    'storage/unauthorized': 'No tienes permiso para subir o ver archivos. Inicia sesión de nuevo.',
    'storage/canceled': 'Se canceló la subida.',
    'storage/unknown': 'Error desconocido al subir el archivo. Intenta de nuevo.',
    'storage/object-not-found': 'El archivo no existe o fue eliminado.',
    'storage/bucket-not-found': 'Error de configuración del almacenamiento.',
    'storage/project-not-found': 'Error de configuración del proyecto.',
    'storage/quota-exceeded': 'Se superó el espacio disponible. Contacta al administrador.',
    'storage/unauthenticated': 'Debes iniciar sesión para subir archivos.',
    'storage/retry-limit-exceeded': 'La subida falló tras varios intentos. Revisa tu conexión.',
  };

  private static readonly FIREBASE_MESSAGES: Record<string, string> = {
    'permission-denied': 'No tienes permiso para realizar esta acción.',
    unavailable: 'El servicio no está disponible. Revisa tu conexión e intenta de nuevo.',
    unauthenticated: 'Debes iniciar sesión para continuar.',
    'network-request-failed': 'Error de conexión. Revisa tu internet e intenta de nuevo.',
    'cancelled-popup-request': 'Se canceló la ventana de inicio de sesión.',
    'popup-closed-by-user': 'Cerraste la ventana sin iniciar sesión.',
    'not-found': 'El recurso solicitado no existe.',
    'already-exists': 'El registro ya existe.',
    'failed-precondition':
      'No se pudo completar. Revisa los datos e inténtalo de nuevo. Si sigue fallando avisa a administración.',
    'invalid-argument':
      'Hay un dato que no cuadra. Revisa los campos e inténtalo de nuevo. Si sigue fallando avisa a administración.',
    'resource-exhausted': 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
    internal: 'Algo falló del lado del servidor. Inténtalo de nuevo. Si sigue fallando avisa a administración.',
    unknown:
      'Ocurrió un error inesperado. Revisa los datos e inténtalo de nuevo. Si sigue fallando avisa a administración.',
  };

  private static readonly FUNCTIONS_MESSAGES: Record<string, string> = {
    'functions/not-found':
      'La función del servidor no está disponible. Las Cloud Functions del portal aún no están desplegadas.',
    'functions/unavailable': 'El servidor no respondió. Revisa tu conexión e intenta de nuevo.',
    'functions/deadline-exceeded': 'La operación tardó demasiado. Intenta de nuevo.',
    'functions/resource-exhausted': 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
    'functions/internal':
      'El servidor no pudo procesar la solicitud. Inténtalo de nuevo. Si sigue fallando avisa a administración.',
  };

  private static readonly CONTEXT_MESSAGES: Record<string, string> = {
    'subir imagen': 'No se pudo subir la imagen. Revisa tu conexión y permisos.',
    'guardar cliente': 'No se pudo guardar el cliente. Intenta de nuevo.',
    'guardar historial': 'No se pudo guardar el historial clínico.',
    'eliminar historial': 'No se pudo borrar el historial clínico.',
    'subir archivos': 'No se pudieron subir algunos archivos. Inténtalo de nuevo.',
    'cargar datos': 'No se pudieron cargar los datos. Revisa tu conexión.',
    'guardar cita': 'No se pudo guardar la cita. Revisa veterinario, horario y datos obligatorios.',
    'cancelar cita': 'No se pudo cancelar la cita.',
    'revertir cita': 'No se pudo revertir el estado de la cita.',
    'guardar vacuna': 'No se pudo guardar la vacuna.',
    'esquema vacuna': 'No se pudo confirmar el esquema de vacunación.',
    'eliminar vacuna': 'No se pudo borrar la vacuna.',
    'cambiar estado vacuna': 'No se pudo cambiar el estado de la vacuna.',
    'guardar paciente': 'No se pudo guardar el paciente.',
    'procesar formulario': 'No se pudo guardar.',
    'guardar producto': 'No se pudo guardar el producto.',
    'guardar proveedor': 'No se pudo guardar el proveedor.',
    'guardar orden': 'No se pudo crear la orden.',
    'recibir orden': 'No se pudo recibir la orden.',
    'cancelar orden': 'No se pudo cancelar la orden.',
    'registrar ajuste':
      'No se pudo registrar el ajuste. Verifica que seas supervisor (administrador o veterinario) y que el motivo esté completo.',
    'registrar entrada': 'No se pudo registrar la entrada.',
    'registrar salida': 'No se pudo registrar la salida.',
    'registrar merma': 'No se pudo registrar la merma. Verifica stock disponible y que el motivo esté completo.',
    'stock insuficiente': 'No hay suficiente stock para esta operación.',
    'autorizar ajuste inventario':
      'Solo un supervisor (administrador o veterinario) puede registrar ajustes de inventario.',
    'resolver alerta': 'No se pudo resolver la alerta.',
    'generar alertas': 'No se pudieron generar las alertas.',
    'eliminar producto': 'No se pudo borrar el producto.',
    'eliminar proveedor': 'No se pudo borrar el proveedor.',
    'cargar citas': 'No se pudieron cargar las citas.',
    'eliminar cita': 'No se pudo borrar la cita.',
    'cambiar estado cita': 'No se pudo cambiar el estado de la cita.',
    'cargar banios': 'No se pudieron cargar los baños.',
    'eliminar banio': 'No se pudo borrar el baño.',
    'cambiar estado banio': 'No se pudo cambiar el estado del baño.',
    'cargar pacientes expediente': 'No se pudieron cargar los datos para buscar pacientes.',
    'guardar usuario': 'No se pudo guardar el usuario.',
    'dar de baja usuario': 'No se pudo borrar al usuario.',
    'guardar recordatorio': 'No se pudo guardar el recordatorio.',
    'eliminar recordatorio': 'No se pudo borrar el recordatorio.',
    'guardar banio': 'No se pudo guardar el baño.',
    'cargar historial expediente': 'No se pudo cargar el historial clínico del paciente.',
    'cargar recordatorios expediente': 'No se pudieron cargar los recordatorios del paciente.',
    'cargar vacunas expediente': 'No se pudieron cargar las vacunas del paciente.',
    'cargar banios expediente': 'No se pudieron cargar los baños del paciente.',
    'cargar actividad expediente': 'No se pudo cargar la actividad del paciente.',
    'devolver visita': 'No se pudo registrar la devolución.',
    'guardar corte de caja': 'No se pudo guardar el corte de caja.',
    'cargar historial detalle': 'No se pudo cargar el detalle del historial.',
    'cargar clientes cita': 'No se pudieron cargar los clientes para la cita.',
    'cargar pacientes cita': 'No se pudieron cargar los pacientes para la cita.',
    'cargar doctores cita': 'No se pudieron cargar los veterinarios.',
    'cargar movimientos producto': 'No se pudieron cargar los movimientos del producto.',
    'cargar productos orden': 'No se pudieron cargar los productos para la orden.',
    'cargar proveedores orden': 'No se pudieron cargar los proveedores para la orden.',
    'cargar estadisticas historiales': 'No se pudieron cargar las estadísticas de historiales.',
    'activar portal cliente': 'No se pudo activar el acceso al portal del cliente.',
    'desactivar portal cliente': 'No se pudo desactivar el acceso al portal.',
    'reenviar acceso portal': 'No se pudo reenviar el acceso al portal.',
    'vincular portal dual': 'No se pudo vincular el portal de mascotas a esta persona.',
    'desvincular portal dual': 'No se pudo quitar el acceso al portal de mascotas.',
    'vincular baño a caja': 'No se pudo registrar el cobro del baño.',
    'registro portal dueño': 'No se pudo completar el registro en el portal.',
    'cambiar contraseña portal': 'No se pudo cambiar la contraseña.',
    'activar avisos clínica': 'No se pudieron activar los avisos de vacunas en este dispositivo.',
    'borrar cliente': 'No se pudo borrar el cliente.',
    'registrar ingreso': 'No se pudo registrar el ingreso.',
    'agregar a visita': 'No se pudo agregar al ticket.',
    'agregar venta a visita': 'No se pudo agregar la venta al ticket.',
    'visita del día': 'No se pudo abrir el ticket del día.',
    'cobrar visita': 'No se pudo cobrar el ticket.',
    'guardar visita': 'No se pudo guardar el ticket.',
    'borrar visita': 'No se pudo borrar el ticket.',
    'cargar visitas': 'No se pudieron cargar los tickets.',
    'cargar caja': 'No se pudo cargar la caja.',
    'cargar productos': 'No se pudieron cargar los productos.',
    'cargar proveedores': 'No se pudieron cargar los proveedores.',
    'cargar consentimientos': 'No se pudieron cargar los consentimientos.',
    'cargar mascotas del cliente': 'No se pudieron cargar las mascotas del cliente.',
    'cargar pensión': 'No se pudo cargar la pensión.',
    'cargar servicios de clínica': 'No se pudieron cargar los servicios.',
    'cargar los cortes': 'No se pudieron cargar los cortes.',
    'vincular cita a caja': 'No se pudo registrar el cobro de la cita.',
    'vincular pensión a caja': 'No se pudo registrar el cobro de la pensión.',
    'marcar llegada': 'No se pudo marcar la llegada.',
    'terminar baño': 'No se pudo terminar el baño.',
    'guardar pensión': 'No se pudo guardar la estancia.',
    'borrar pensión': 'No se pudo borrar la estancia.',
    'guardar defaults baño': 'No se pudieron guardar los precios de baño.',
    'guardar defaults pensión': 'No se pudieron guardar los precios de pensión.',
    'guardar tarifas de peluquería': 'No se pudieron guardar las tarifas de peluquería.',
    'guardar tarifas de domicilio': 'No se pudieron guardar las tarifas de domicilio.',
    'guardar meta de inversión': 'No se pudo guardar la meta de inversión.',
    'enviar consentimiento por whatsapp': 'No se pudo enviar el consentimiento por WhatsApp.',
    'enviar ticket whatsapp': 'No se pudo enviar el ticket por WhatsApp.',
    'descargar pdf ticket': 'No se pudo descargar el ticket.',
    'descargar pdf de consentimiento': 'No se pudo descargar el consentimiento.',
    'guardar configuración':
      'No se pudo guardar la configuración de la clínica. Revisa tu conexión e inténtalo de nuevo.',
  };

  /** Spec 134 — Diagnóstico se engancha aquí para registrar los errores que ve la persona. */
  static alMostrarError: ((error: unknown, context?: string) => void) | null = null;

  /** Anota el error en Diagnóstico sin mostrar nada. */
  registrar(error: unknown, context?: string): void {
    try {
      ErrorMessagesService.alMostrarError?.(error, context);
    } catch {
      /* registrar nunca debe impedir mostrar el mensaje */
    }
  }

  /** Spec 149 — «No se pudo guardar la cita»: qué acción falló, sin pedir que revisen datos que estaban bien. */
  queNoSePudo(contexto: string): string {
    const texto = contexto.trim();
    if (/^no se /i.test(texto)) return texto.replace(/\.$/, '');
    const conocido = ErrorMessagesService.CONTEXT_MESSAGES[texto.toLowerCase()];
    if (conocido) return conocido.split('. ')[0].replace(/\.$/, '');
    return `No se pudo ${texto}`;
  }

  getUserMessage(error: unknown, context?: string): string {
    this.registrar(error, context);
    if (error == null) {
      return this.getGenericMessage(context);
    }

    const err = error as { code?: string; message?: string; details?: unknown };

    if (err.code) {
      const storageMsg = ErrorMessagesService.STORAGE_MESSAGES[err.code];
      if (storageMsg) return storageMsg;

      const functionsMsg = ErrorMessagesService.FUNCTIONS_MESSAGES[err.code];
      const serverMsg = ErrorMessagesService.extractCallableMessage(err);
      if (serverMsg) return serverMsg;
      if (functionsMsg) return functionsMsg;

      const bareCode = String(err.code).replace(/^functions\//, '');
      const firebaseMsg =
        ErrorMessagesService.FIREBASE_MESSAGES[err.code] || ErrorMessagesService.FIREBASE_MESSAGES[bareCode];
      if (firebaseMsg) return firebaseMsg;
    }

    const fallbackMsg = ErrorMessagesService.extractCallableMessage(err);
    if (fallbackMsg) return fallbackMsg;

    return this.getGenericMessage(context);
  }

  /** Mensaje útil de Cloud Functions (HttpsError), evitando códigos crudos como "internal". */
  private static extractCallableMessage(err: { code?: string; message?: string; details?: unknown }): string | null {
    const raw = typeof err.message === 'string' ? err.message.trim() : '';
    const bareCode = String(err.code || '')
      .replace(/^functions\//, '')
      .toLowerCase();
    const generic = new Set(['internal', 'unknown', 'not-found', 'deadline-exceeded', bareCode]);

    if (raw && raw.length > 0 && raw.length < 240 && !raw.includes(' at ') && !raw.includes('Error:')) {
      if (!generic.has(raw.toLowerCase())) {
        return raw;
      }
    }

    if (typeof err.details === 'string' && err.details.trim().length > 0 && err.details.length < 240) {
      return err.details.trim();
    }

    return null;
  }

  private getGenericMessage(context?: string): string {
    if (context) {
      const ctx = context.toLowerCase().trim();
      const known = ErrorMessagesService.CONTEXT_MESSAGES[ctx];
      if (known) return known;
    }
    return 'Ocurrió un error. Revisa los datos e inténtalo de nuevo. Si sigue fallando avisa a administración.';
  }
}
