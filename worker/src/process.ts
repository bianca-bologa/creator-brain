/* One job, start to finish: validate input -> load photos -> run the model (or the mock) -> validate the result ->
   strip Romanian diacritics -> complete. Every failure becomes a JobError: permanent ones fail the job, others are
   requeued with backoff (the database stops after max_attempts). */
import { INPUT_SCHEMAS, JobKind, RESULT_SCHEMAS, stripRoDiacriticsDeep, type JobInput, type Lang, type MediaRef } from './contract.ts';
import { JobError, backoffSeconds } from './errors.ts';
import { loadImages, type Download } from './images.ts';
import type { Logger } from './log.ts';
import type { ImageBlock } from './prompts.ts';

export type ClaimedJob = { id: string; user_id: string; kind: string; lang: string; input: unknown; attempts: number };

export type Queue = {
  complete: (id: string, result: Record<string, unknown>) => Promise<boolean>;
  fail: (id: string, code: string, retryAfterSeconds: number | null) => Promise<string | null>;
};

export type RunModel = (kind: JobKind, lang: Lang, input: unknown, images: ImageBlock[], signal?: AbortSignal) => Promise<unknown>;

export type Deps = {
  queue: Queue;
  download: Download;
  run: RunModel;
  mode: 'mock' | 'claude';
  model: string | null;
  maxImageBytes: number;
  log: Logger;
  signal?: AbortSignal;
};

const mediaOf = (kind: JobKind, input: unknown): MediaRef[] =>
  kind === 'image_analysis' ? (input as JobInput<'image_analysis'>).media : kind === 'generate' ? (input as JobInput<'generate'>).media : [];

/** What the model sees: storage paths are internal and are replaced by media ids. */
export function modelInput(kind: JobKind, input: unknown): unknown {
  if (kind !== 'image_analysis' && kind !== 'generate') return input;
  const i = input as { media: MediaRef[] };
  return { ...i, media: i.media.map((m) => ({ mediaId: m.mediaId })) };
}

/** Checks the schema cannot express: results refer only to the photos of this job, one slide per photo. */
export function checkResult(kind: JobKind, input: unknown, result: Record<string, unknown>) {
  const ids = new Set(mediaOf(kind, input).map((m) => m.mediaId));
  if (kind === 'image_analysis') {
    const imgs = (result as { images: { mediaId: string }[] }).images;
    if (imgs.some((x) => !ids.has(x.mediaId))) throw new JobError('invalid_output');
  }
  if (kind === 'generate') {
    const slides = (result as { slides: { mediaId: string }[] }).slides;
    if (slides.length !== ids.size || slides.some((s) => !ids.has(s.mediaId))) throw new JobError('invalid_output');
  }
}

export async function processJob(job: ClaimedJob, d: Deps): Promise<'done' | 'retry' | 'failed' | 'lost'> {
  const started = Date.now();
  const kindP = JobKind.safeParse(job.kind);
  const lang: Lang = job.lang === 'en' ? 'en' : 'ro';
  try {
    if (!kindP.success) throw new JobError('invalid_input');
    const kind = kindP.data;
    const input = INPUT_SCHEMAS[kind].safeParse(job.input);
    if (!input.success) throw new JobError('invalid_input');

    const refs = mediaOf(kind, input.data);
    const images = d.mode === 'claude' && refs.length ? await loadImages(refs, job.user_id, d.download, d.maxImageBytes) : [];
    if (d.mode === 'mock') refs.forEach((r) => { if (r.storagePath.split('/')[0] !== job.user_id) throw new JobError('media_not_owned'); });

    const raw = await d.run(kind, lang, d.mode === 'claude' ? modelInput(kind, input.data) : input.data, images, d.signal);
    const parsed = RESULT_SCHEMAS[kind].safeParse(raw);
    if (!parsed.success) throw new JobError('invalid_output');
    let data = parsed.data as Record<string, unknown>;
    checkResult(kind, input.data, data);
    if (lang === 'ro') data = stripRoDiacriticsDeep(data);

    const ok = await d.queue.complete(job.id, { mode: d.mode, model: d.model, lang, data });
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
