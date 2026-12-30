/* Loads a job's photos for the model. Paths never come from the job: they are the stored paths of the job owner's own
   media rows (jobInput.ts), and each must be exactly where the app puts that photo,
   "<user_id>/<project_id>/<content_project_id>/<media_id>.<ext>" (previews ".preview.jpg"), with lower-case UUIDs
   equal to the job's owner, project and post and the row's id. Nothing else gets through: no "%" (an encoded "..",
   which fetch would normalise into another user's folder), "?", "#", backslash or dot segments. The bytes must really
   be a JPEG/PNG/WebP/GIF (checked by signature, not by the stored type), and size is capped. */
import { JobError } from './errors.ts';
import type { ImageBlock } from './prompts.ts';

export type Download = (path: string) => Promise<Uint8Array | null>;

/** A photo to send: its media id and the stored path to download. */
export type MediaFile = { mediaId: string; path: string };
/** Whose photos a job may read. */
export type MediaScope = { userId: string; projectId: string; contentId: string };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATH_RE = new RegExp(`^(${UUID})/(${UUID})/(${UUID})/(${UUID})\\.(jpg|png|webp|mp4|mov|preview\\.jpg)$`);

export function sniffImageType(b: Uint8Array): ImageBlock['mediaType'] | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  if (b.length >= 4 && String.fromCharCode(...b.slice(0, 4)) === 'GIF8') return 'image/gif';
  return null;
}

/** Throws media_not_owned unless `path` is exactly this photo's place in the job owner's post folder. */
export function assertMediaPath(path: unknown, scope: MediaScope, mediaId: string): asserts path is string {
  const m = typeof path === 'string' && path.length <= 400 ? PATH_RE.exec(path) : null;
  if (!m || m[1] !== scope.userId || m[2] !== scope.projectId || m[3] !== scope.contentId || m[4] !== mediaId) throw new JobError('media_not_owned');
}

export async function loadImages(files: MediaFile[], scope: MediaScope, download: Download, maxBytes: number): Promise<ImageBlock[]> {
  files.forEach((f) => assertMediaPath(f.path, scope, f.mediaId)); // all checked before the first download
  const out: ImageBlock[] = [];
  for (const f of files) {
    const bytes = await download(f.path);
    if (!bytes) throw new JobError('media_missing');
    if (bytes.length > maxBytes) throw new JobError('media_too_large');
    const type = sniffImageType(bytes);
    if (!type) throw new JobError('media_type');
    out.push({ mediaId: f.mediaId, mediaType: type, base64: Buffer.from(bytes).toString('base64') });
  }
  return out;
}
