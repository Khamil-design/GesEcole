/**
 * Browser-side image helpers for student photos.
 * Photos are resized/compressed to small JPEG data URLs so they can be stored
 * offline in localStorage without exhausting the ~5 MB browser quota.
 */

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_DIMENSION = 240;
const JPEG_QUALITY = 0.72;

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|svg)$/i.test(file.name);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire l’image.'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Image illisible ou corrompue.'));
    img.onload = () => resolve(img);
    img.src = src;
  });
}

/**
 * Resize/compress a school logo while preserving transparency for PNG/WEBP/SVG.
 * Uses a data URL so it works offline and in printed documents.
 */
export async function fileToLogoDataUrl(file: File, maxDimension = 320): Promise<string> {
  if (!isImageFile(file)) {
    throw new Error('Format d’image non pris en charge (JPG, PNG, WEBP, SVG, GIF).');
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error('Image trop volumineuse (max. 8 Mo).');
  }
  const raw = await readAsDataUrl(file);
  const keepAlpha = /png|webp|svg/i.test(file.type) || /\.(png|webp|svg)$/i.test(file.name);
  try {
    const img = await loadImage(raw);
    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || maxDimension) * scale));
    const height = Math.max(1, Math.round((img.height || maxDimension) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return raw;
    if (!keepAlpha) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    let out = keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85);
    // If a transparent PNG is too large for localStorage, fall back to white-background JPEG
    if (keepAlpha && out.length > 160000) {
      const ctx2 = canvas.getContext('2d');
      if (ctx2) {
        ctx2.globalCompositeOperation = 'destination-over';
        ctx2.fillStyle = '#ffffff';
        ctx2.fillRect(0, 0, width, height);
      }
      out = canvas.toDataURL('image/jpeg', 0.8);
    }
    return out;
  } catch {
    return raw;
  }
}

export function fileToPhotoDataUrl(
  file: File,
  maxDimension = MAX_DIMENSION,
  quality = JPEG_QUALITY
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!isImageFile(file)) {
      reject(new Error('Format d’image non pris en charge (JPG, PNG, WEBP, GIF).'));
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      reject(new Error('Image trop volumineuse (max. 8 Mo).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire l’image.'));
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => reject(new Error('Image illisible ou corrompue.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          // Fallback to the raw data URL if canvas is unavailable
          resolve(raw);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(raw);
        }
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}
