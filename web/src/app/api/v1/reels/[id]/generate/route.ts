/* POST { kind: "hooks" | "descriptions" }: a new batch for the reel ("Generate more"). A waiting or running batch is
   returned instead of queueing another. Poll it with GET /api/v1/ai-jobs/:id. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { generateReelItems } from '@/server/services/reels';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    return json({ job: await generateReelItems(ctx, (await params).id, await readJson(request, 1024)) }, 202);
  } catch (e) { return apiError(e); }
}
