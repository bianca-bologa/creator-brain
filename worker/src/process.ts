/* One job, start to finish: build the input from the owner's rows (the job's own `input` column is ignored) ->
   validate it -> load photos -> run the model (or the mock) -> validate the result -> strip Romanian diacritics ->
   complete. Every failure becomes a JobError: permanent ones fail the job, others are requeued with backoff (the
   database stops after max_attempts). */
import { INPUT_SCHEMAS, JobKind, RESULT_SCHEMAS, stripRoDiacriticsDeep, type JobInput, type Lang, type MediaRef } from './contract.ts';
import { checkResult } from './checks.ts';
import { JobError, backoffSeconds } from './errors.ts';
import { loadImages, type Download } from './images.ts';
import { buildJobInput, type Rows } from './jobInput.ts';
import type { Logger } from './log.ts';
import type { ImageBlock } from './prompts.ts';

/** A claimed ai_jobs row. `input` may still be there on old rows; it is never read. */
export type ClaimedJob = {
  id: string; user_id: string; project_id: string; content_project_id: string | null; kind: string; lang: string;
  attempts: number; created_at?: string | null; input?: unknown; reel_id?: string | null; reel_item_id?: string | null;
};

export type Queue = {
  complete: (id: string, result: Record<string, unknown>) => Promise<boolean>;
  fail: (id: string, code: string, retryAfterSeconds: number | null) => Promise<string | null>;
};

export type RunModel = (kind: JobKind, lang: Lang, input: unknown, images: ImageBlock[], signal?: AbortSignal) => Promise<unknown>;

export type Deps = {
  queue: Queue;
  rows: Rows;
  download: Download;
  run: RunModel;
  mode: 'mock' | 'claude';
  model: string | null;
  maxImageBytes: number;
  log: Logger;
  signal?: AbortSignal;
};

/** What the model sees of the photos: their media ids (they arrive as image blocks labelled with them). */
export function modelInput(kind: JobKind, input: unknown): unknown {
  if (kind !== 'image_analysis' && kind !== 'generate') return input;
  const i = input as { media: MediaRef[] };
  return { ...i, media: i.media.map((m) => ({ mediaId: m.mediaId })) };
}

export async function processJob(job: ClaimedJob, d: Deps): Promise<'done' | 'retry' | 'failed' | 'lost'> {
  const started = Date.now();
  const kindP = JobKind.safeParse(job.kind);
  const lang: Lang = job.lang === 'en' ? 'en' : 'ro';
  try {
    if (!kindP.success) throw new JobError('invalid_input');
    const kind = kindP.data;
    const built = await buildJobInput({ ...job, kind }, d.rows); // checks ownership and every photo path
    const input = INPUT_SCHEMAS[kind].safeParse(built.input);
    if (!input.success) throw new JobError('invalid_input');

    const images = d.mode === 'claude' && built.files.length && built.scope ? await loadImages(built.files, built.scope, d.download, d.maxImageBytes) : [];

    const raw = await d.run(kind, lang, d.mode === 'claude' ? modelInput(kind, input.data) : input.data, images, d.signal);
    const parsed = RESULT_SCHEMAS[kind].safeParse(raw);
    if (!parsed.success) throw new JobError('invalid_output');
    let data = checkResult(kind, input.data, parsed.data as Record<string, unknown>);
    if (lang === 'ro') data = stripRoDiacriticsDeep(data);

    /* Angles say which story they answer, so the app can tell when the story changed since (stale angles). */
    const basis = kind === 'angles' ? { basis: { story: (input.data as JobInput<'angles'>).story.story } } : {};
    const ok = await d.queue.complete(job.id, { mode: d.mode, model: d.model, lang, data, ...basis });
    d.log.info(ok ? 'job.done' : 'job.lost', { jobId: job.id, kind, ms: Date.now() - started, images: images.length });
    return ok ? 'done' : 'lost';
  } catch (e) {
    const err = e instanceof JobError ? e : new JobError('internal');
    const retry = err.retryable ? backoffSeconds(err.code, job.attempts) : null;
    const status = await d.queue.fail(job.id, err.code, retry).catch(() => null);
    d.log.warn('job.failed', { jobId: job.id, kind: job.kind, code: err.code, attempts: job.attempts, retryIn: retry, status, ms: Date.now() - started });
    return status === 'queued' ? 'retry' : 'failed';
  }
}
