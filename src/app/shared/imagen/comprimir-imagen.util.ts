/**
 * Spec 139 — reduce la foto antes de subirla: una foto de celular (4–12 MB) queda en ~150–400 KB,
 * se sube rápido y ya no aparece «La imagen no puede ser mayor a 5 MB».
 * Si el navegador no puede procesarla, regresa el archivo original.
 */
export interface OpcionesComprimir {
  maxLado?: number;
  calidad?: number;
}

export function medidasReducidas(ancho: number, alto: number, maxLado: number): { ancho: number; alto: number } {
  if (!(ancho > 0 && alto > 0)) return { ancho: 0, alto: 0 };
  const lado = Math.max(ancho, alto);
  if (lado <= maxLado) return { ancho, alto };
  const f = maxLado / lado;
  return { ancho: Math.round(ancho * f), alto: Math.round(alto * f) };
}

export async function comprimirImagen(archivo: Blob, opciones: OpcionesComprimir = {}): Promise<Blob> {
  const maxLado = opciones.maxLado ?? 1280;
  const calidad = opciones.calidad ?? 0.82;
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return archivo;
    const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const { ancho, alto } = medidasReducidas(bmp.width, bmp.height, maxLado);
    if (!ancho || !alto) return archivo;
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) return archivo;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(bmp, 0, 0, ancho, alto);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', calidad));
    if (!blob) return archivo;
    // Si ya venía ligera y en JPEG, no la empeoramos.
    return blob.size < archivo.size || archivo.type !== 'image/jpeg' ? blob : archivo;
  } catch {
    return archivo;
  }
}
