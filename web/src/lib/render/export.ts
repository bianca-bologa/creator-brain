/* Export rendering (browser-only): one slide at full resolution, drawn by the same drawSlide as every preview, from
   the ORIGINAL photo (never the small preview), encoded as PNG or JPEG. The original is loaded fresh with CORS
   (crossOrigin="anonymous") and not cached, so ten large photos do not stay in a phone's memory.
   A canvas that drew a photo without CORS approval is "tainted" and cannot be encoded; that is reported as
   ExportFailure('tainted') instead of an exception from deep inside the browser. */
import type { LookStyle } from '@/lib/looks/style';
import { drawSlide, isTainted, type Photo, type Slide } from './draw';
import { fontsReady } from './fonts';

export type ExportProblem = 'photo' | 'tainted' | 'encode';
export class ExportFailure extends Error {
  constructor(public readonly code: ExportProblem) { super(code); this.name = 'ExportFailure'; }
}

/** Loads a photo for drawing with CORS; throws ExportFailure('photo') when it cannot be loaded or decoded. */
export async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new ExportFailure('photo'));
    img.src = src;
  });
  try { await img.decode(); } catch { /* already loaded; decode() can fail on some browsers for large images */ }
  if (!img.naturalWidth || !img.naturalHeight) throw new ExportFailure('photo');
  return img;
}

/**
 * After a photo failed to load: true when the storage answered but without CORS approval for this site (a CORS
 * request fails while an opaque one succeeds), false for a network or expiry problem. Used to word the error.
 */
export async function corsBlocked(src: string): Promise<boolean> {
  try { await fetch(src, { mode: 'cors', cache: 'no-store', credentials: 'omit' }); return false; } catch { /* blocked or offline */ }
  try { await fetch(src, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }); return true; } catch { return false; }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new ExportFailure('encode'))), type, quality);
    } catch (e) {
      reject(new ExportFailure(e instanceof DOMException && e.name === 'SecurityError' ? 'tainted' : 'encode'));
    }
  });
}

/** Renders one slide at w x h and encodes it (type: image/png or image/jpeg; quality 0-1, JPEG only). */
export async function renderSlideBlob(img: Photo | null, slide: Slide, style: LookStyle & { offsetY?: number }, w: number, h: number, type: string, quality: number): Promise<Blob> {
  await fontsReady(style);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  try {
    drawSlide(canvas, img, slide, style);
    if (img && isTainted(canvas)) throw new ExportFailure('tainted');
    return await toBlob(canvas, type, quality);
  } finally {
    /* Free the bitmap memory now rather than at garbage collection (matters on phones). */
    canvas.width = 0; canvas.height = 0;
  }
}
