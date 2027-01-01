/* One hook or description. PATCH { text?, spoken?, cta?, hashtags?, saved? }: edit or save it.
   POST: regenerate just this item (the others stay); a waiting or running job for it is returned instead. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { editReelItem, regenerateReelItem } from '@/server/services/reels';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string; itemId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const { id, itemId } = await params;
    return json({ item: await editReelItem(ctx, id, itemId, await readJson(request, 16 * 1024)) });
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const { id, itemId } = await params;
    return json({ job: await regenerateReelItem(ctx, id, itemId) }, 202);
  } catch (e) { return apiError(e); }
}
