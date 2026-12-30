/* POST { angleId, lookId? }: saves the chosen angle and look and queues the generated content.
   POST { regenerate: true }: the same angle and look again. Returns the job to poll (GET /api/v1/ai-jobs/:id). */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { getLocale } from '@/server/preferences';
import { regenerate, startGenerate } from '@/server/services/contentAi';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    const id = (await params).id;
    const body = (await readJson(request, 1024)) as { regenerate?: unknown } | null;
    const lang = await getLocale();
    const job = body?.regenerate === true ? await regenerate(ctx, id, lang) : await startGenerate(ctx, id, body, lang);
    return json({ job }, 202);
  } catch (e) { return apiError(e); }
}
