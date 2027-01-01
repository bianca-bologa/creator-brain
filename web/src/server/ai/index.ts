/* The AI boundary of the app. Mirrors prototype/js/ai.js (followups, strategy, image analysis, angles, content), but
   nothing here calls a model: each function enqueues a job that the worker on the always-on Mac runs with the
   Claude CLI, and returns the job so the UI can poll it (GET /api/v1/ai-jobs/:id or useAiJob()).
   A job carries only its kind and ids. The worker builds the model's input itself from the owner's stored rows
   (worker/src/jobInput.ts) against the shared contract in src/shared/ai/schemas.ts, and the result is validated on
   both sides. */
import 'server-only';
import type { JobKind, Lang } from '@/shared/ai/schemas';
import type { AuthedContext } from '../auth/session';
import { enqueueAiJob, getAiJob, getWorkerStatus, type AiJobView } from '../repositories/aiJobs';

type Target = { projectId: string; contentProjectId?: string | null; lang: Lang };
/** A reel job: the reel, and the item when regenerating a single one. */
type ReelTarget = { projectId: string; reelId: string; reelItemId?: string | null; lang: Lang };

const enqueue = (ctx: AuthedContext, kind: JobKind, t: Target) =>
  enqueueAiJob(ctx.db, ctx.user.id, { kind, projectId: t.projectId, contentProjectId: t.contentProjectId ?? null, lang: t.lang });
const enqueueReel = (ctx: AuthedContext, kind: 'reel_hooks' | 'reel_descriptions', t: ReelTarget) =>
  enqueueAiJob(ctx.db, ctx.user.id, { kind, projectId: t.projectId, reelId: t.reelId, reelItemId: t.reelItemId ?? null, lang: t.lang });

export const AI = {
  followups: (ctx: AuthedContext, t: Target) => enqueue(ctx, 'followups', t),
  strategy: (ctx: AuthedContext, t: Target) => enqueue(ctx, 'strategy', t),
  imageAnalysis: (ctx: AuthedContext, t: Target) => enqueue(ctx, 'image_analysis', t),
  angles: (ctx: AuthedContext, t: Target) => enqueue(ctx, 'angles', t),
  content: (ctx: AuthedContext, t: Target) => enqueue(ctx, 'generate', t),
  reelHooks: (ctx: AuthedContext, t: ReelTarget) => enqueueReel(ctx, 'reel_hooks', t),
  reelDescriptions: (ctx: AuthedContext, t: ReelTarget) => enqueueReel(ctx, 'reel_descriptions', t),
  job: (ctx: AuthedContext, jobId: string) => getAiJob(ctx.db, ctx.user.id, jobId),
  worker: (ctx: AuthedContext) => getWorkerStatus(ctx.db),
};

export type { AiJobView };
