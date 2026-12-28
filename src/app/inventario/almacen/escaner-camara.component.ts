import { AfterViewInit, Component, ElementRef, EventEmitter, OnDestroy, Output, ViewChild } from '@angular/core';

interface DetectorCodigos {
  detect(origen: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}
type ConstructorDetector = new () => DetectorCodigos;

function constructorDetector(): ConstructorDetector | undefined {
  return (window as unknown as { BarcodeDetector?: ConstructorDetector }).BarcodeDetector;
}

/** El navegador trae lector de códigos (Chrome en Android; en iPhone todavía no). */
export function camaraPuedeEscanear(): boolean {
  return !!constructorDetector() && !!navigator.mediaDevices?.getUserMedia;
}

/** Spec 146 — lee códigos con la cámara, uno tras otro. El mismo código cuenta otra vez a los 2 segundos. */
@Component({
  selector: 'app-escaner-camara',
  template: `
    <div class="alm-camara">
      <video #video playsinline muted aria-label="Cámara para escanear"></video>
      <button mat-raised-button type="button" (click)="cerrar.emit()">Cerrar cámara</button>
    </div>
  `,
})
export class EscanerCamaraComponent implements AfterViewInit, OnDestroy {
  @ViewChild('video') video!: ElementRef<HTMLVideoElement>;
  @Output() codigo = new EventEmitter<string>();
  @Output() cerrar = new EventEmitter<void>();
  @Output() falla = new EventEmitter<unknown>();

  private camara: MediaStream | null = null;
  private reloj: ReturnType<typeof setTimeout> | null = null;
  private destruido = false;
  private ultimo = { valor: '', cuando: 0 };

  async ngAfterViewInit(): Promise<void> {
    const Detector = constructorDetector();
    if (!Detector) return;
    try {
      const camara = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (this.destruido) {
        camara.getTracks().forEach((t) => t.stop());
        return;
      }
      this.camara = camara;
      this.video.nativeElement.srcObject = camara;
      await this.video.nativeElement.play();
      void this.leer(new Detector());
    } catch (error) {
      if (!this.destruido) this.falla.emit(error);
    }
  }

  private async leer(detector: DetectorCodigos): Promise<void> {
    if (this.destruido) return;
    try {
      const valor = (await detector.detect(this.video.nativeElement))[0]?.rawValue?.trim();
      const ahora = Date.now();
      if (valor && !this.destruido && (valor !== this.ultimo.valor || ahora - this.ultimo.cuando > 2000)) {
        this.ultimo = { valor, cuando: ahora };
        this.codigo.emit(valor);
      }
    } catch {
      /* cuadro sin imagen todavía: se intenta con el siguiente */
    }
    if (!this.destruido) this.reloj = setTimeout(() => void this.leer(detector), 250);
  }

  ngOnDestroy(): void {
    this.destruido = true;
    if (this.reloj) clearTimeout(this.reloj);
    this.camara?.getTracks().forEach((t) => t.stop());
  }
}
