import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImage } from './compressImage';

const photo = (name = 'IMG_1.PNG', type = 'image/png', size = 1000) =>
  new File([new Uint8Array(size)], name, { type, lastModified: 42 });

function mockCanvas(blob: Blob | null) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ fillRect() {}, drawImage() {} }),
    toBlob: (cb: BlobCallback) => cb(blob),
  };
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement);
  return canvas;
}
function mockBitmap(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  return bitmap;
}

afterEach(() => vi.unstubAllGlobals());

describe('compressImage', () => {
  it('passes non-raster files through untouched', async () => {
    mockBitmap(10, 10);
    for (const file of [
      photo('a.gif', 'image/gif'),
      photo('a.svg', 'image/svg+xml'),
      photo('a.pdf', 'application/pdf'),
    ]) {
      expect(await compressImage(file)).toBe(file);
    }
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('keeps the original when decoding fails', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('broken')));
    const file = photo();
    expect(await compressImage(file)).toBe(file);
  });

  it('keeps the original when the browser cannot decode at all', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const file = photo();
    expect(await compressImage(file)).toBe(file);
  });

  it('keeps the original when the result is not smaller', async () => {
    mockBitmap(100, 100);
    mockCanvas(new Blob([new Uint8Array(2000)], { type: 'image/jpeg' }));
    const file = photo();
    expect(await compressImage(file)).toBe(file);
  });

  it('returns a smaller JPEG with a .jpg name and caps the long edge at 3000 px', async () => {
    const bitmap = mockBitmap(6000, 4000);
    const canvas = mockCanvas(new Blob([new Uint8Array(200)], { type: 'image/jpeg' }));
    const result = await compressImage(photo());
    expect(result.type).toBe('image/jpeg');
    expect(result.name).toBe('IMG_1.jpg');
    expect(result.size).toBe(200);
    expect([canvas.width, canvas.height]).toEqual([3000, 2000]);
    expect(bitmap.close).toHaveBeenCalled();
  });
});
