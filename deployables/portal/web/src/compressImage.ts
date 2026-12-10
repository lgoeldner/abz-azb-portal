const MAX_EDGE = 3000;
const QUALITY = 0.88;
const RASTER = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Re-encodes a photo as JPEG (long edge <= 3000 px, EXIF orientation applied) before upload.
 * Returns the original file whenever compression is not applicable, fails or does not shrink it,
 * so a compression problem never blocks an upload.
 */
export async function compressImage(file: File): Promise<File> {
  if (!RASTER.includes(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return file;
      context.fillStyle = '#fff'; // JPEG has no alpha; keep transparent PNG/WebP areas white
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
      if (!blob || blob.size >= file.size) return file;
      const name = file.name.replace(/\.[^./\\]*$/, '') + '.jpg';
      return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
    } finally {
      bitmap.close();
    }
  } catch {
    return file;
  }
}
