/* One reel. GET: the reel, its items and the jobs still waiting, running or failed (finished jobs are applied first).
   PATCH: the brief. DELETE: the reel with its items and jobs. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { deleteReel, loadReel, patchReel } from '@/server/services/reels';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    return json(await loadReel(ctx, (await params).id));
  } catch (e) { return apiError(e); }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    return json({ reel: await patchReel(ctx, (await params).id, await readJson(request, 16 * 1024)) });
  } catch (e) { return apiError(e); }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    await deleteReel(ctx, (await params).id);
    return json({ ok: true });
  } catch (e) { return apiError(e); }
}
