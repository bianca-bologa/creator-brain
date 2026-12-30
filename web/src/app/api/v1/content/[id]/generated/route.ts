/* GET: the generated hooks, slides, captions, CTAs and tags (a finished job is applied first).
   PATCH: one edit, e.g. { kind: "hook", id, text } or { kind: "captionSelect", id } (see GeneratedEdit). */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { editGenerated, loadGenerated } from '@/server/services/contentAi';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    return json(await loadGenerated(ctx, (await params).id));
  } catch (e) { return apiError(e); }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const id = (await params).id;
    await editGenerated(ctx, id, await readJson(request, 16 * 1024));
    return json({ ok: true });
  } catch (e) { return apiError(e); }
}
