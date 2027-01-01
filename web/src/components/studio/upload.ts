/* Browser uploads to the private media bucket (used by the media step and by photo replacement): a JPEG preview of a
   photo with its EXIF orientation applied, and a PUT to a signed upload URL the server made for a path it chose. The
   original file is uploaded exactly as it is. */
import { PREVIEW_MAX_BYTES, PREVIEW_MAX_SIDE } from '@/lib/content';

/** A JPEG preview (orientation applied, long side at most PREVIEW_MAX_SIDE) and the photo's displayed size. */
export async function makePreview(file: Blob): Promise<{ blob: Blob; width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = bmp;
    const k = Math.min(1, PREVIEW_MAX_SIDE / Math.max(width, height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width * k)); c.height = Math.max(1, Math.round(height * k));
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    for (const q of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size <= PREVIEW_MAX_BYTES) return { blob, width, height };
    }
    return null;
  } catch { return null; }
}

/** PUTs a file to a signed upload URL with progress (fetch cannot report upload progress). */
export function putFile(url: string, body: Blob, type: string, apiKey: string, onProgress?: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('content-type', type);
    x.setRequestHeader('x-upsert', 'false');
    x.setRequestHeader('cache-control', 'max-age=3600');
    x.setRequestHeader('apikey', apiKey);
    if (onProgress) x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(String(x.status))));
    x.onerror = () => reject(new Error('network'));
    x.send(body);
  });
}

