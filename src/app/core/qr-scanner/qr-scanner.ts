import {
  Component,
  ElementRef,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

@Component({
  selector: 'app-qr-scanner',
  template: `
    <button
      type="button"
      class="btn btn-outline-primary text-nowrap"
      title="Escanear el QR del producto"
      (click)="openCamera()"
    >
      <i class="bi bi-camera me-1"></i>Escanear
    </button>

    @if (open()) {
      <div class="qr-scan" role="dialog" aria-modal="true" aria-label="Escanear QR">
        <div class="qr-scan__panel">
          <h2 class="h5 mb-2">Escanear producto</h2>
          <p class="qr-scan__hint">Apunta la cámara al QR. El código es el SKU del producto.</p>
          <video #preview class="qr-scan__camera" autoplay playsinline muted></video>
          @if (error()) {
            <p class="qr-scan__error">{{ error() }}</p>
          }
          <button type="button" class="btn btn-outline-secondary" (click)="close()">
            Cancelar
          </button>
        </div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: contents;
      }

      .qr-scan {
        position: fixed;
        inset: 0;
        z-index: 2100;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        background: rgba(12, 18, 24, 0.86);
      }

      .qr-scan__panel {
        width: min(420px, 100%);
        padding: 1rem;
        border-radius: 12px;
        background: #fff;
        text-align: center;
      }

      .qr-scan__hint {
        margin-bottom: 0.75rem;
        color: var(--ax-muted);
        font-size: 0.92rem;
      }

      .qr-scan__camera {
        width: 100%;
        min-height: 240px;
        margin-bottom: 0.75rem;
        border-radius: 8px;
        background: #111;
        object-fit: cover;
      }

      .qr-scan__error {
        margin-bottom: 0.75rem;
        color: var(--ax-danger, #b42318);
      }
    `,
  ],
})
export class QrScanner implements OnDestroy {
  readonly scanned = output<string>();

  protected readonly open = signal(false);
  protected readonly error = signal('');

  private readonly preview = viewChild<ElementRef<HTMLVideoElement>>('preview');
  private stream: MediaStream | null = null;
  private timer = 0;
  private reading = false;

  ngOnDestroy(): void {
    this.stop();
  }

  openCamera(): void {
    if (this.open()) return;
    this.error.set('');
    this.reading = false;
    this.open.set(true);

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.error.set(
        'La cámara solo se abre con https. En el celular abre el sitio con https y acepta el aviso del certificado.'
      );
      return;
    }

    window.setTimeout(() => void this.start(), 0);
  }

  close(): void {
    this.stop();
  }

  private async start(): Promise<void> {
    if (!this.open()) return;

    const Detector = (window as Window & { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Detector) {
      this.error.set('Este navegador no puede leer QR con la cámara. Prueba con Chrome actualizado.');
      return;
    }

    const video = this.preview()?.nativeElement;
    if (!video) return;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      video.srcObject = this.stream;
      await video.play();
    } catch {
      this.error.set('No se pudo abrir la cámara. Revisa el permiso del navegador.');
      this.stopTracks();
      return;
    }

    const detector = new Detector({ formats: ['qr_code'] });
    const tick = async () => {
      if (!this.open() || this.reading) return;
      try {
        const codes = await detector.detect(video);
        const sku = codes[0]?.rawValue?.trim();
        if (sku) {
          this.reading = true;
          this.scanned.emit(sku);
          this.stop();
          return;
        }
      } catch {
        // A single frame can fail while the camera is still starting.
      }
      this.timer = window.setTimeout(() => void tick(), 200);
    };
    void tick();
  }

  private stop(): void {
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.stopTracks();
    this.open.set(false);
  }

  private stopTracks(): void {
    const video = this.preview()?.nativeElement;
    if (video) video.srcObject = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
