/* GET: one job's state and, when done, its validated result, plus whether the AI computer is online. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json } from '@/server/http';
import { getAiJob, getWorkerStatus } from '@/server/repositories/aiJobs';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { db, user } = await requireApiUser(request);
    const { id } = await ctx.params;
    const job = await getAiJob(db, user.id, id);
    const worker = job.status === 'queued' ? await getWorkerStatus(db) : null;
    return json({ job, workerOnline: worker ? worker.online : null });
  } catch (e) { return apiError(e); }
}
