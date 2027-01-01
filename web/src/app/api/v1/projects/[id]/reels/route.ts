/* GET: a project's reels, newest first (topic, status, item counts). POST: a new reel from its brief
   ({ topic, videoNotes?, audience?, tones?, toneNote?, goal? }); its first hooks and descriptions are queued in the
   app language. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { getLocale } from '@/server/preferences';
import { createReel, loadReelList } from '@/server/services/reels';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    return json({ reels: await loadReelList(ctx, (await params).id) });
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    const r = await createReel(ctx, (await params).id, await readJson(request, 16 * 1024), await getLocale());
    return json(r, 201);
  } catch (e) { return apiError(e); }
}
