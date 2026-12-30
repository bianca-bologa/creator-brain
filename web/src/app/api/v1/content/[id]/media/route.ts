/* Uploads, in two steps (the file itself goes straight to Storage, not through this server):
   POST { action: "prepare", files: [{ name, type, size, width, height, preview }] } -> signed upload URLs per file;
   PUT each file (and its JPEG preview) to its URL; then
   POST { action: "confirm", file: { mediaId, name, type, size, width, height, preview } } -> the recorded media.
   PATCH { ids }: the media order. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { RepoError } from '@/server/repositories/errors';
import { confirmUpload, prepareUploads, reorderMedia, withUrls } from '@/server/services/content';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const id = (await params).id;
    const body = (await readJson(request, 16 * 1024)) as { action?: unknown; files?: unknown; file?: unknown } | null;
    if (body?.action === 'prepare') return json(await prepareUploads(ctx, id, { files: body.files }));
    if (body?.action === 'confirm') {
      const [media] = await withUrls(ctx, [await confirmUpload(ctx, id, body.file)]);
      return json({ media }, 201);
    }
    throw new RepoError('not_found');
  } catch (e) { return apiError(e); }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const media = await reorderMedia(ctx, (await params).id, await readJson(request, 4096));
    return json({ media: await withUrls(ctx, media) });
  } catch (e) { return apiError(e); }
}
