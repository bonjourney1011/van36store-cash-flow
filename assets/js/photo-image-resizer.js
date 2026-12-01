// Shrinks a machine photo in the browser before upload: 1600px on the long side, JPEG.
// A 12 MP phone photo (3-5 MB) becomes ~250-600 KB, so one upload fits a weak 4G link.
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;
const MAX_INPUT_BYTES = 40 * 1024 * 1024;

async function loadBitmap(file) {
  if (globalThis.createImageBitmap) {
    // Browsers apply the EXIF rotation here, so portrait photos stay upright.
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('decode'));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * file -> { base64, mime: 'image/jpeg', dataUrl }.
 * Throws Error('too-large') or Error('decode') (e.g. HEIC on a desktop browser).
 */
export async function resizeMachinePhoto(file) {
  if (!file || file.size > MAX_INPUT_BYTES) throw new Error('too-large');
  const source = await loadBitmap(file);
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) throw new Error('decode');
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (source.close) source.close();
  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  // iOS Safari caps total canvas memory: release it before the next photo.
  canvas.width = 0;
  canvas.height = 0;
  return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mime: 'image/jpeg', dataUrl };
}
