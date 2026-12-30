/* One post. GET: the post and its media (signed URLs, no storage paths). PATCH: title, format, story fields or look.
   DELETE: the post, its rows and every stored file in its folder. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { deleteContent, loadPost, patchContent, withUrls } from '@/server/services/content';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const { content, media } = await loadPost(ctx, (await params).id);
    return json({ content, media: await withUrls(ctx, media) });
  } catch (e) { return apiError(e); }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    return json({ content: await patchContent(ctx, (await params).id, await readJson(request, 32 * 1024)) });
  } catch (e) { return apiError(e); }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    await deleteContent(ctx, (await params).id);
    return json({ ok: true });
  } catch (e) { return apiError(e); }
}
