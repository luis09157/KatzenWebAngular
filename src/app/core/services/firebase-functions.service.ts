import { Injectable } from '@angular/core';
import { AngularFireAuth } from '@angular/fire/compat/auth';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import firebase from 'firebase/compat/app';
import { firstValueFrom } from 'rxjs';
import { LoggerService } from '../logger.service';
import { accessFromAuthClaims } from '../utils/auth-claims-access.util';

export interface SyncClaimsResult {
  success?: boolean;
  role?: string;
  staffRole?: string;
  clienteId?: string;
  message?: string;
}

export interface ProvisionStaffResult {
  success?: boolean;
  uid?: string;
  email?: string;
  staffRole?: string;
  message?: string;
}

export interface UpdateStaffResult {
  success?: boolean;
  uid?: string;
  staffRole?: string;
  message?: string;
  /** false si el UID no existe en Firebase Auth (personal legacy). Spec 088. */
  authUserExists?: boolean;
}

export interface ProvisionStaffInput {
  email: string;
  password: string;
  nombre: string;
  telefono: string;
  perfil: string;
}

export interface UpdateStaffInput {
  uid: string;
  nombre?: string;
  telefono?: string;
  perfil?: string;
  activo?: boolean;
  email?: string;
}

export interface PortalClientActionResult {
  success?: boolean;
  message?: string;
  emailSent?: boolean;
  uid?: string;
  clienteId?: string;
  email?: string;
}

export interface PortalClientActionInput {
  clienteId: string;
}

export interface RegisterPortalOwnerInput {
  nombre: string;
  apellidoPaterno?: string;
  correo: string;
  telefono?: string;
  /** Spec 047 ola 3: desambigua fichas con el mismo teléfono. */
  nombreMascota?: string;
  acceptPrivacy: boolean;
  confirmClienteId?: string;
  skipPhoneMatch?: boolean;
}

export interface RegisterPortalOwnerResult {
  success?: boolean;
  message?: string;
  emailSent?: boolean;
  clienteId?: string;
  email?: string;
  /** Spec 047: true si se vinculó a ficha clínica existente. */
  linkedExisting?: boolean;
  matchKind?: 'email' | 'phone' | 'new';
  needsConfirmation?: boolean;
  needsPetName?: boolean;
  suggestedClienteId?: string;
  petNames?: string[];
  maskedPhone?: string;
}

export interface LinkStaffPortalInput {
  staffUid: string;
  clienteId: string;
}

export interface LinkStaffPortalResult {
  success?: boolean;
  uid?: string;
  clienteId?: string;
  dualAccess?: boolean;
  message?: string;
}

export interface SyncClaimsOpciones {
  /** Si el token ya trae este acceso, no esperar a la función. */
  siYaTiene?: 'staff' | 'client';
  /** Corre al terminar la función (bien o mal), aunque no se haya esperado. App Check va aquí. */
  alTerminar?: () => void;
}

/** Entrar y navegar en este rato no vuelve a llamar a la función. */
const SYNC_VIGENTE_MS = 10 * 60_000;

/** El SDK espera 70s y getToken() de App Check no tiene tope: no bloquear el login. */
const SYNC_MY_CLAIMS_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('syncMyClaims timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  });
}

@Injectable({ providedIn: 'root' })
export class FirebaseFunctionsService {
  constructor(
    private afAuth: AngularFireAuth,
    private fns: AngularFireFunctions,
    private logger: LoggerService
  ) {}

  /** Sincronización en curso o ya hecha en esta visita: login, selector y guards la piden uno tras otro. */
  private sync: { sesion: string; hechaEn: number | null; promesa: Promise<SyncClaimsResult | null> } | null = null;

  /**
   * Sincroniza custom claims desde Katzen/AuthPerfiles (Cloud Function syncMyClaims).
   *
   * Sin opciones espera siempre a la función. Con `siYaTiene` (spec 154) no detiene la pantalla cuando el
   * token ya trae ese acceso: la función corre atrás. El token manda en las reglas de la base, y quien entra
   * vuelve a leer AuthPerfiles, así que una cuenta dada de baja sigue sin pasar.
   */
  async syncMyClaims(opciones: SyncClaimsOpciones = {}): Promise<SyncClaimsResult | null> {
    const terminar = (): void => opciones.alTerminar?.();
    const user = await this.afAuth.currentUser;
    if (!user) {
      terminar();
      return null;
    }

    const sesion = `${user.uid}|${user.metadata?.lastSignInTime ?? ''}`;
    if (!opciones.siYaTiene) {
      return this.iniciarSync(user, sesion).finally(terminar);
    }

    const previa = this.sync?.sesion === sesion ? this.sync : null;
    if (previa?.hechaEn && Date.now() - previa.hechaEn < SYNC_VIGENTE_MS) {
      terminar();
      return previa.promesa;
    }

    const promesa = (previa && !previa.hechaEn ? previa.promesa : this.iniciarSync(user, sesion)).finally(terminar);
    return (await this.tokenAlcanza(user, opciones.siYaTiene)) ? null : promesa;
  }

  private async tokenAlcanza(user: firebase.User, acceso: 'staff' | 'client'): Promise<boolean> {
    try {
      const claims = accessFromAuthClaims((await user.getIdTokenResult()).claims);
      if (acceso === 'staff') {
        return claims.staffAccess;
      }
      // Con contraseña temporal hay que confirmar antes: si ya la cambió, el token viejo lo regresaría a cambiarla.
      return claims.clientAccess && !!claims.clienteId && !claims.mustChangePassword;
    } catch {
      return false;
    }
  }

  private iniciarSync(user: firebase.User, sesion: string): Promise<SyncClaimsResult | null> {
    const registro = { sesion, hechaEn: null as number | null, promesa: this.llamarSync(user) };
    this.sync = registro;
    void registro.promesa.then((resultado) => {
      if (resultado) {
        registro.hechaEn = Date.now();
      } else if (this.sync === registro) {
        this.sync = null;
      }
    });
    return registro.promesa;
  }

  private async llamarSync(user: firebase.User): Promise<SyncClaimsResult | null> {
    try {
      const callable = this.fns.httpsCallable<Record<string, never>, SyncClaimsResult>('syncMyClaims', {
        timeout: SYNC_MY_CLAIMS_TIMEOUT_MS,
      });
      const result = await withTimeout(firstValueFrom(callable({})), SYNC_MY_CLAIMS_TIMEOUT_MS);
      await withTimeout(user.getIdToken(true), SYNC_MY_CLAIMS_TIMEOUT_MS);
      return result ?? null;
    } catch (error) {
      this.logger.warn('syncMyClaims no disponible — usando perfil RTDB/claims existentes', error);
      return null;
    }
  }

  /** Crea cuenta Auth + AuthPerfiles + Usuarios (solo admin). */
  async provisionStaffUser(input: ProvisionStaffInput): Promise<ProvisionStaffResult> {
    const callable = this.fns.httpsCallable<ProvisionStaffInput, ProvisionStaffResult>('provisionStaffUser');
    return firstValueFrom(callable(input));
  }

  /** Actualiza staff en RTDB + Auth y re-sincroniza claims (solo admin). */
  async updateStaffUser(input: UpdateStaffInput): Promise<UpdateStaffResult> {
    const callable = this.fns.httpsCallable<UpdateStaffInput, UpdateStaffResult>('updateStaffUser');
    return firstValueFrom(callable(input));
  }

  async provisionPortalClient(clienteId: string): Promise<PortalClientActionResult> {
    const callable = this.fns.httpsCallable<PortalClientActionInput, PortalClientActionResult>('provisionPortalClient');
    return firstValueFrom(callable({ clienteId }));
  }

  /** Self-registro dueño desde landing (callable pública). */
  async registerPortalOwner(input: RegisterPortalOwnerInput): Promise<RegisterPortalOwnerResult> {
    const callable = this.fns.httpsCallable<RegisterPortalOwnerInput, RegisterPortalOwnerResult>('registerPortalOwner');
    return firstValueFrom(callable(input));
  }

  async deactivatePortalClient(clienteId: string): Promise<PortalClientActionResult> {
    const callable = this.fns.httpsCallable<PortalClientActionInput, PortalClientActionResult>(
      'deactivatePortalClient'
    );
    return firstValueFrom(callable({ clienteId }));
  }

  async resendPortalClientAccess(clienteId: string): Promise<PortalClientActionResult> {
    const callable = this.fns.httpsCallable<PortalClientActionInput, PortalClientActionResult>(
      'resendPortalClientAccess'
    );
    return firstValueFrom(callable({ clienteId }));
  }

  /** Vincula Cliente a staff existente (perfil dual). Solo admin. */
  async linkStaffPortalCliente(staffUid: string, clienteId: string): Promise<LinkStaffPortalResult> {
    const callable = this.fns.httpsCallable<LinkStaffPortalInput, LinkStaffPortalResult>('linkStaffPortalCliente');
    return firstValueFrom(callable({ staffUid, clienteId }));
  }

  /** Quita vínculo dual (staff solo admin). Solo admin. Spec 015. */
  async unlinkStaffPortalCliente(staffUid: string): Promise<LinkStaffPortalResult> {
    const callable = this.fns.httpsCallable<{ staffUid: string }, LinkStaffPortalResult>('unlinkStaffPortalCliente');
    return firstValueFrom(callable({ staffUid }));
  }

  async clearMustChangePassword(): Promise<{ success?: boolean; message?: string }> {
    const callable = this.fns.httpsCallable<Record<string, never>, { success?: boolean; message?: string }>(
      'clearMustChangePassword'
    );
    const result = await firstValueFrom(callable({}));
    const user = await this.afAuth.currentUser;
    if (user) {
      await user.getIdToken(true);
    }
    return result;
  }
}
