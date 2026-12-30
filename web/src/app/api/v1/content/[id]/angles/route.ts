/* GET: the angles step (angles, the job to show, photos). POST { force?, retryAnalysis?, skipAnalysis? }: moves the
   step forward (photo analysis, then angles) and returns what to wait for: { stage: "ready" } or { stage, job }. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { getLocale } from '@/server/preferences';
import { loadAngles, runAngles } from '@/server/services/contentAi';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    return json(await loadAngles(ctx, (await params).id));
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const step = await runAngles(ctx, (await params).id, await readJson(request, 1024), await getLocale());
    return json(step, step.stage === 'ready' ? 200 : 202);
  } catch (e) { return apiError(e); }
}
