import { comprimirImagen, medidasReducidas } from './comprimir-imagen.util';

describe('comprimirImagen (spec 139)', () => {
  it('calcula medidas sin pasar del lado máximo y respeta la proporción', () => {
    expect(medidasReducidas(4000, 3000, 1280)).toEqual({ ancho: 1280, alto: 960 });
    expect(medidasReducidas(800, 600, 1280)).toEqual({ ancho: 800, alto: 600 });
    expect(medidasReducidas(0, 10, 1280)).toEqual({ ancho: 0, alto: 0 });
  });

  it('una foto grande sale como JPEG de máximo 1280 px y más ligera', async () => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2000;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `hsl(${i * 7}, 70%, 50%)`;
      ctx.fillRect((i * 37) % 3000, (i * 53) % 2000, 200, 200);
    }
    const png = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'));
    const out = await comprimirImagen(png);
    expect(out.type).toBe('image/jpeg');
    expect(out.size).toBeLessThan(png.size);
    const bmp = await createImageBitmap(out);
    expect(Math.max(bmp.width, bmp.height)).toBe(1280);
  });

  it('si no es imagen, regresa el archivo tal cual', async () => {
    const txt = new Blob(['hola'], { type: 'text/plain' });
    expect(await comprimirImagen(txt)).toBe(txt);
  });
});
