/* AI jobs: the app's only way to "call" the AI. It enqueues a job with validated input and reads the result, which
   the worker (worker/) writes. Users can never set status or result (column grants + RLS in the migration). */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { INPUT_SCHEMAS, JobKind, Lang, RESULT_SCHEMAS, ResultEnvelope, type JobKind as Kind } from '@/shared/ai/schemas';
import type { AiJobRow, Database, Json } from '@/types/db';
import { Uuid } from '../validation/common';
import { RepoError, fromPostgrest } from './errors';

type Db = SupabaseClient<Database>;

export const EnqueueRequest = z.object({
  kind: JobKind,
  projectId: Uuid,
  contentProjectId: Uuid.nullable().default(null),
  lang: Lang,
  input: z.unknown(),
});

/** A job as the UI sees it: no worker internals, the result validated against the contract. */
export type AiJobView = {
  id: string;
  kind: Kind;
  status: AiJobRow['status'];
  lang: AiJobRow['lang'];
  createdAt: string;
  finishedAt: string | null;
  attempts: number;
  error: string | null;
  result: ResultEnvelope | null;
};

const VIEW_COLUMNS = 'id, kind, status, lang, created_at, finished_at, attempts, error, result';

export function toView(row: Pick<AiJobRow, 'id' | 'kind' | 'status' | 'lang' | 'created_at' | 'finished_at' | 'attempts' | 'error' | 'result'>): AiJobView {
  let result: ResultEnvelope | null = null;
  let error = row.error;
  if (row.status === 'done') {
    const env = ResultEnvelope.safeParse(row.result);
    const data = env.success ? RESULT_SCHEMAS[row.kind].safeParse(env.data.data) : null;
    if (env.success && data?.success) result = env.data;
    else error = 'invalid_result';
  }
  return { id: row.id, kind: row.kind, status: result || row.status !== 'done' ? row.status : 'error', lang: row.lang, createdAt: row.created_at, finishedAt: row.finished_at, attempts: row.attempts, error, result };
}

export async function enqueueAiJob(db: Db, userId: string, request: unknown): Promise<AiJobView> {
  Uuid.parse(userId);
  const r = EnqueueRequest.parse(request);
  const input = INPUT_SCHEMAS[r.kind].parse(r.input);
  const { data, error } = await db.from('ai_jobs')
    .insert({ project_id: r.projectId, content_project_id: r.contentProjectId, kind: r.kind, lang: r.lang, input: input as Json })
    .select(VIEW_COLUMNS).single();
  if (error) throw fromPostgrest(error);
  return toView(data as AiJobRow);
}

export async function getAiJob(db: Db, userId: string, jobId: string): Promise<AiJobView> {
  const id = Uuid.safeParse(jobId);
  if (!id.success) throw new RepoError('not_found');
  const { data, error } = await db.from('ai_jobs').select(VIEW_COLUMNS).eq('user_id', Uuid.parse(userId)).eq('id', id.data).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toView(data as AiJobRow);
}

/** Online when any worker sent a heartbeat in the last two minutes. */
export async function getWorkerStatus(db: Db, now = new Date()): Promise<{ online: boolean; lastSeenAt: string | null }> {
  const { data, error } = await db.from('ai_workers').select('last_seen_at').order('last_seen_at', { ascending: false }).limit(1);
  if (error) throw fromPostgrest(error);
  const last = data?.[0]?.last_seen_at ?? null;
  return { online: !!last && now.getTime() - new Date(last).getTime() < 120_000, lastSeenAt: last };
}

/** The most recent job of a kind for a project (to resume showing its state after a reload), or null. */
export async function latestAiJob(db: Db, userId: string, projectId: string, kind: Kind): Promise<AiJobView | null> {
  const pid = Uuid.safeParse(projectId);
  if (!pid.success) throw new RepoError('not_found');
  const { data, error } = await db.from('ai_jobs').select(VIEW_COLUMNS)
    .eq('user_id', Uuid.parse(userId)).eq('project_id', pid.data).eq('kind', JobKind.parse(kind))
    .order('created_at', { ascending: false }).limit(1);
  if (error) throw fromPostgrest(error);
  const row = (data as AiJobRow[] | null)?.[0];
  return row ? toView(row) : null;
}

/** A job's stored input (to check what a finished job was asked), or null. */
export async function getAiJobInput(db: Db, userId: string, jobId: string): Promise<unknown> {
  const id = Uuid.safeParse(jobId);
  if (!id.success) throw new RepoError('not_found');
  const { data, error } = await db.from('ai_jobs').select('input').eq('user_id', Uuid.parse(userId)).eq('id', id.data).maybeSingle();
  if (error) throw fromPostgrest(error);
  return (data as { input?: unknown } | null)?.input ?? null;
}
