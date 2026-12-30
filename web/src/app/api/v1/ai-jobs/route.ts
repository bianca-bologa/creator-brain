/* POST: enqueue an AI job ({ kind, projectId, contentProjectId?, lang, input }). The input is validated against the
   shared contract for that kind; the worker runs it and the caller polls GET /api/v1/ai-jobs/:id. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { enqueueAiJob } from '@/server/repositories/aiJobs';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { db, user } = await requireApiUser(request);
    const job = await enqueueAiJob(db, user.id, await readJson(request, 256 * 1024));
    return json({ job }, 202);
  } catch (e) { return apiError(e); }
}
