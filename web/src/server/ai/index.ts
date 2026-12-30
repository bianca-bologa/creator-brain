/* The AI boundary of the app. Mirrors prototype/js/ai.js (followups, strategy, image analysis, angles, content), but
   nothing here calls a model: each function enqueues a job that the worker on the always-on Mac runs with the
   Claude CLI, and returns the job so the UI can poll it (GET /api/v1/ai-jobs/:id or useAiJob()).
   Input and result shapes are the shared contract in src/shared/ai/schemas.ts, validated on both sides. */
import 'server-only';
import type { JobInput, JobKind, Lang } from '@/shared/ai/schemas';
import type { AuthedContext } from '../auth/session';
import { enqueueAiJob, getAiJob, getWorkerStatus, type AiJobView } from '../repositories/aiJobs';

type Target = { projectId: string; contentProjectId?: string | null; lang: Lang };

const enqueue = <K extends JobKind>(ctx: AuthedContext, kind: K, t: Target, input: JobInput<K>) =>
  enqueueAiJob(ctx.db, ctx.user.id, { kind, projectId: t.projectId, contentProjectId: t.contentProjectId ?? null, lang: t.lang, input });

export const AI = {
  followups: (ctx: AuthedContext, t: Target, input: JobInput<'followups'>) => enqueue(ctx, 'followups', t, input),
  strategy: (ctx: AuthedContext, t: Target, input: JobInput<'strategy'>) => enqueue(ctx, 'strategy', t, input),
  imageAnalysis: (ctx: AuthedContext, t: Target, input: JobInput<'image_analysis'>) => enqueue(ctx, 'image_analysis', t, input),
  angles: (ctx: AuthedContext, t: Target, input: JobInput<'angles'>) => enqueue(ctx, 'angles', t, input),
  content: (ctx: AuthedContext, t: Target, input: JobInput<'generate'>) => enqueue(ctx, 'generate', t, input),
  job: (ctx: AuthedContext, jobId: string) => getAiJob(ctx.db, ctx.user.id, jobId),
  worker: (ctx: AuthedContext) => getWorkerStatus(ctx.db),
};

export type { AiJobView };
