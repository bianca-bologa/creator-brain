/* Loads a job's photos for the model. Each storage path must sit in the job owner's folder ("<user_id>/..."), the
   bytes must really be a JPEG/PNG/WebP/GIF (checked by signature, not by the stored type), and size is capped. */
import { JobError } from './errors.ts';
import type { ImageBlock } from './prompts.ts';
import type { MediaRef } from './contract.ts';

export type Download = (path: string) => Promise<Uint8Array | null>;

export function sniffImageType(b: Uint8Array): ImageBlock['mediaType'] | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  if (b.length >= 4 && String.fromCharCode(...b.slice(0, 4)) === 'GIF8') return 'image/gif';
  return null;
}

export function assertOwnedPath(path: string, userId: string) {
  const parts = path.split('/');
  if (parts[0] !== userId || parts.length < 2 || parts.some((p) => p === '' || p === '.' || p === '..')) throw new JobError('media_not_owned');
}

export async function loadImages(refs: MediaRef[], userId: string, download: Download, maxBytes: number): Promise<ImageBlock[]> {
  refs.forEach((r) => assertOwnedPath(r.storagePath, userId));
  const out: ImageBlock[] = [];
  for (const r of refs) {
    const bytes = await download(r.storagePath);
    if (!bytes) throw new JobError('media_missing');
    if (bytes.length > maxBytes) throw new JobError('media_too_large');
    const type = sniffImageType(bytes);
    if (!type) throw new JobError('media_type');
    out.push({ mediaId: r.mediaId, mediaType: type, base64: Buffer.from(bytes).toString('base64') });
  }
  return out;
}
