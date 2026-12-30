/* The AI steps of a post, in order: photo analysis (image_analysis) -> angles -> generated content (generate).
   Each step enqueues a job for the worker and, once it is done, applies its result to the post exactly once (the
   post remembers which job it applied). Inputs are built here from stored data (the creator's answers, the approved
   strategy, the story, the photos' storage paths), never from what the browser sends. */
import 'server-only';
import { strategySummary } from '@/lib/strategy';
import { AnglesResult, ImageAnalysisResult, type JobInput, type Lang, type MediaRef } from '@/shared/ai/schemas';
import { isImageType, mediaChanged as mediaChangedFn, normaliseHashtags } from '@/lib/content';
import { applyToAll } from '@/lib/editor';
import { AI } from '../ai';
import type { AuthedContext } from '../auth/session';
import { getAiJobInput, type AiJobView } from '../repositories/aiJobs';
import { RepoError } from '../repositories/errors';
import { getProject } from '../repositories/projects';
import {
  applyGenerateJob, getContent, latestContentJob, listContent, listGenerated, listMedia, selectOption, setMediaAnalysis, updateContent, updateSlideStyle, updateSlideText, updateText,
  type Angle, type ContentView, type Generated, type MediaView,
} from '../repositories/content';
import { AnglesRun, GenerateRun, GeneratedEdit } from '../validation/content';
import { effectiveLook, lookContext, withUrls, type LookContext, type MediaItem } from './content';
import { projectContext } from './projectContext';
import { approvedStrategy } from './strategy';

const active = (j: AiJobView | null): boolean => !!j && (j.status === 'queued' || j.status === 'running');

/** Photos the AI looks at, in slide order. Videos are kept for a later phase. */
export const imagesOf = (media: MediaView[]) => media.filter((m) => m.kind === 'image').sort((a, b) => a.position - b.position);

/** What the model gets for a photo: the browser-made preview (orientation applied, small), else the original. */
export function mediaRef(m: MediaView): MediaRef | null {
  if (m.kind !== 'image') return null;
  if (m.previewPath) return { mediaId: m.id, storagePath: m.previewPath, mimeType: 'image/jpeg' };
  return isImageType(m.mimeType) ? { mediaId: m.id, storagePath: m.storagePath, mimeType: m.mimeType } : null;
}

/* ---------- applying finished jobs ---------- */

async function applyAnalysis(ctx: AuthedContext, c: ContentView, media: MediaView[], job: AiJobView | null): Promise<{ content: ContentView; media: MediaView[] }> {
  if (!job || job.status !== 'done' || !job.result || c.analysisJobId === job.id) return { content: c, media };
  const r = ImageAnalysisResult.safeParse(job.result.data);
  if (!r.success) return { content: c, media };
  const mode = job.result.mode;
  const mine = new Set(media.map((m) => m.id));
  for (const img of r.data.images) {
    if (!mine.has(img.mediaId)) continue; // a photo removed since: ignore
    const { mediaId, ...rest } = img;
    const order = r.data.suggestedOrder.indexOf(mediaId);
    await setMediaAnalysis(ctx.db, ctx.user.id, c.id, mediaId, { ...rest, order: order >= 0 ? order : null, mode });
  }
  const content = await updateContent(ctx.db, ctx.user.id, c.id, { analysisJobId: job.id });
  return { content, media: await listMedia(ctx.db, ctx.user.id, c.id) };
}

async function applyAngles(ctx: AuthedContext, c: ContentView, job: AiJobView | null): Promise<ContentView> {
  if (!job || job.status !== 'done' || !job.result || c.anglesJobId === job.id) return c;
  const r = AnglesResult.safeParse(job.result.data);
  if (!r.success) return c;
  /* Angles written for a story that was changed since are stale (the change cleared the old ones): not applied. */
  const input = await getAiJobInput(ctx.db, ctx.user.id, job.id);
  const asked = (input as { story?: { story?: unknown } } | null)?.story?.story;
  if (typeof asked !== 'string' || asked.trim() !== c.story.story.trim()) return c;
  return updateContent(ctx.db, ctx.user.id, c.id, { angles: r.data.angles, anglesJobId: job.id });
}

/* ---------- angles ---------- */

export type AnglesState = {
  content: ContentView;
  media: MediaItem[];
  /** The job the screen should show: analysis or angles while waiting, running or failed. */
  job: (AiJobView & { stage: 'analysis' | 'angles' }) | null;
  looks: LookContext;
  /** The photo order the analysis suggests, when it differs from the current one. */
  suggestedOrder: string[] | null;
  strategyApproved: boolean;
};

const suggested = (media: MediaView[]): string[] | null => {
  const imgs = imagesOf(media);
  if (imgs.length < 2 || imgs.some((m) => m.analysis?.order == null)) return null;
  const order = [...imgs].sort((a, b) => (a.analysis!.order! - b.analysis!.order!)).map((m) => m.id);
  return order.every((idv, i) => idv === imgs[i]!.id) ? null : order;
};

export async function loadAngles(ctx: AuthedContext, contentId: string): Promise<AnglesState> {
  let content = await getContent(ctx.db, ctx.user.id, contentId);
  let media = await listMedia(ctx.db, ctx.user.id, content.id);
  const [aJob, gJob] = await Promise.all([latestContentJob(ctx.db, ctx.user.id, content.id, 'image_analysis'), latestContentJob(ctx.db, ctx.user.id, content.id, 'angles')]);
  ({ content, media } = await applyAnalysis(ctx, content, media, aJob));
  content = await applyAngles(ctx, content, gJob);
  let job: AnglesState['job'] = null;
  if (gJob && (active(gJob) || (gJob.status === 'error' && content.anglesJobId !== gJob.id))) job = { ...gJob, stage: 'angles' };
  else if (!content.angles.length && aJob && (active(aJob) || (aJob.status === 'error' && content.analysisJobId !== aJob.id))) job = { ...aJob, stage: 'analysis' };
  const [items, looks, strat] = await Promise.all([withUrls(ctx, media), lookContext(ctx, content.projectId), approvedStrategy(ctx, content.projectId)]);
  return { content, media: items, job, looks, suggestedOrder: suggested(media), strategyApproved: !!strat.approved };
}

export type AnglesStep = { stage: 'ready' } | { stage: 'analysis' | 'angles'; job: AiJobView };

/**
 * Moves the angles step forward and says what to wait for: applies finished jobs, analyses photos that have no
 * analysis yet, then asks for angles. A waiting or running job is reused (a double tap never queues twice); a
 * failed one is shown until the person retries (retryAnalysis / force) or continues without the analysis.
 */
export async function runAngles(ctx: AuthedContext, contentId: string, input: unknown, lang: Lang): Promise<AnglesStep> {
  const opts = AnglesRun.parse(input ?? {});
  let content = await getContent(ctx.db, ctx.user.id, contentId);
  if (!content.story.story.trim()) throw new RepoError('conflict', 'story missing');
  let media = await listMedia(ctx.db, ctx.user.id, content.id);
  const [aJob, gJob] = await Promise.all([latestContentJob(ctx.db, ctx.user.id, content.id, 'image_analysis'), latestContentJob(ctx.db, ctx.user.id, content.id, 'angles')]);
  ({ content, media } = await applyAnalysis(ctx, content, media, aJob));
  content = await applyAngles(ctx, content, gJob);

  if (gJob && active(gJob)) return { stage: 'angles', job: gJob };
  if (content.angles.length && !opts.force) return { stage: 'ready' };
  if (gJob?.status === 'error' && content.anglesJobId !== gJob.id && !opts.force && !opts.retryAnalysis && !opts.skipAnalysis) return { stage: 'angles', job: gJob };

  const pending = imagesOf(media).filter((m) => !m.analysis).map(mediaRef).filter((r): r is MediaRef => !!r);
  if (pending.length && !opts.skipAnalysis) {
    if (aJob && active(aJob)) return { stage: 'analysis', job: aJob };
    const failed = aJob?.status === 'error' && content.analysisJobId !== aJob.id;
    if (aJob && failed && !opts.retryAnalysis) return { stage: 'analysis', job: aJob };
    const job = await AI.imageAnalysis(ctx, { projectId: content.projectId, contentProjectId: content.id, lang }, { media: pending.slice(0, 10) });
    return { stage: 'analysis', job };
  }
  const job = await AI.angles(ctx, { projectId: content.projectId, contentProjectId: content.id, lang }, await anglesInput(ctx, content, media));
  return { stage: 'angles', job };
}

async function anglesInput(ctx: AuthedContext, c: ContentView, media: MediaView[]): Promise<JobInput<'angles'>> {
  const [project, strat, others] = await Promise.all([getProject(ctx.db, ctx.user.id, c.projectId), approvedStrategy(ctx, c.projectId), listContent(ctx.db, ctx.user.id, c.projectId, 30)]);
  return {
    project: projectContext(project),
    strategy: strat.approved ? strategySummary(strat.approved.doc) : null,
    format: c.format,
    story: c.story,
    imageSummaries: imagesOf(media).flatMap((m) => (m.analysis ? [m.analysis.summary.slice(0, 400)] : [])).slice(0, 10),
    recent: others.filter((o) => o.id !== c.id && o.chosenAngle).slice(0, 5).map((o) => ({ title: o.title.slice(0, 160), approach: o.chosenAngle!.approach })),
  };
}

/* ---------- generate ---------- */

/** Saves the chosen angle and look, then queues the generated content (a waiting or running job is reused). */
export async function startGenerate(ctx: AuthedContext, contentId: string, input: unknown, lang: Lang): Promise<AiJobView> {
  const run = GenerateRun.parse(input);
  const c0 = await getContent(ctx.db, ctx.user.id, contentId);
  const angle = c0.angles.find((a) => a.id === run.angleId) ?? (c0.chosenAngle?.id === run.angleId ? c0.chosenAngle : null);
  if (!angle || angle.weak) throw new RepoError('not_found', 'angle');
  const lc = await lookContext(ctx, c0.projectId);
  if (run.lookId && !lc.looks.some((l) => l.id === run.lookId)) throw new RepoError('not_found', 'look');
  const c = await updateContent(ctx.db, ctx.user.id, c0.id, { chosenAngle: angle, lookId: run.lookId });
  return queueGenerate(ctx, c, lc, lang);
}

/** "Regenerate all": the same angle and look again. */
export async function regenerate(ctx: AuthedContext, contentId: string, lang: Lang): Promise<AiJobView> {
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  if (!c.chosenAngle) throw new RepoError('conflict', 'no angle');
  return queueGenerate(ctx, c, await lookContext(ctx, c.projectId), lang);
}

async function queueGenerate(ctx: AuthedContext, c: ContentView, lc: LookContext, lang: Lang): Promise<AiJobView> {
  const last = await latestContentJob(ctx.db, ctx.user.id, c.id, 'generate');
  if (last && active(last)) return last;
  const media = await listMedia(ctx.db, ctx.user.id, c.id);
  const images = imagesOf(media);
  const refs = images.map(mediaRef).filter((r): r is MediaRef => !!r);
  if (!refs.length) throw new RepoError('conflict', 'no photos');
  const [project, strat] = await Promise.all([getProject(ctx.db, ctx.user.id, c.projectId), approvedStrategy(ctx, c.projectId)]);
  const a = c.chosenAngle!;
  const input: JobInput<'generate'> = {
    project: projectContext(project),
    strategy: strat.approved ? strategySummary(strat.approved.doc) : null,
    format: c.format,
    story: c.story,
    angle: { name: a.name, approach: a.approach, objective: a.objective, line: a.line, why: a.why },
    lookName: effectiveLook(lc, c.lookId).name,
    media: refs,
    imageSummaries: images.flatMap((m) => (m.analysis ? [{ mediaId: m.id, summary: m.analysis.summary.slice(0, 400), calmArea: m.analysis.calmArea, cautions: m.analysis.cautions }] : [])),
    videos: media.length - images.length,
  };
  return AI.content(ctx, { projectId: c.projectId, contentProjectId: c.id, lang }, input);
}

/* ---------- the generated content screen ---------- */

export type GeneratedState = {
  content: ContentView;
  media: MediaItem[];
  generated: Generated;
  /** The generate job to show: waiting, running, or failed (and newer than what is shown). */
  job: AiJobView | null;
  look: ReturnType<typeof effectiveLook>;
  /** Photos were added, removed or reordered after generating. */
  mediaChanged: boolean;
  /** Applying the finished job failed (for example a photo it refers to was removed meanwhile). */
  applyFailed: boolean;
};

export async function loadGenerated(ctx: AuthedContext, contentId: string): Promise<GeneratedState> {
  let content = await getContent(ctx.db, ctx.user.id, contentId);
  const job = await latestContentJob(ctx.db, ctx.user.id, content.id, 'generate');
  let applyFailed = false;
  if (job?.status === 'done' && job.result && content.generateJobId !== job.id) {
    try { content = await applyGenerateJob(ctx.db, ctx.user.id, content.id, job.id); } catch (e) {
      if (!(e instanceof RepoError)) throw e;
      applyFailed = true;
      console.error('[content] applying generated content failed:', e.code);
    }
  }
  const [media, generated, lc] = await Promise.all([listMedia(ctx.db, ctx.user.id, content.id), listGenerated(ctx.db, ctx.user.id, content.id), lookContext(ctx, content.projectId)]);
  const shownJob = job && (active(job) || (job.status === 'error' && content.generateJobId !== job.id)) ? job : null;
  const images = imagesOf(media);
  return {
    content, media: await withUrls(ctx, media), generated, job: shownJob, look: effectiveLook(lc, content.lookId),
    mediaChanged: mediaChangedFn(generated.slides.map((s) => s.mediaId), images.map((m) => m.id)), applyFailed,
  };
}

/** One edit from the generated content screen or the editor. Selecting or editing the selected hook also updates slide 1. */
export async function editGenerated(ctx: AuthedContext, contentId: string, input: unknown): Promise<void> {
  const e = GeneratedEdit.parse(input);
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  const uid = ctx.user.id;
  const firstHookSlide = async (text: string) => {
    const g = await listGenerated(ctx.db, uid, c.id);
    const s = g.slides[0];
    if (s && s.role === 'hook') await updateSlideText(ctx.db, uid, c.id, s.id, { heading: text });
  };
  switch (e.kind) {
    case 'hook': {
      await updateText(ctx.db, uid, 'hooks', c.id, e.id, e.text);
      const g = await listGenerated(ctx.db, uid, c.id);
      if (g.hooks.find((h) => h.id === e.id)?.selected) await firstHookSlide(e.text);
      return;
    }
    case 'hookSelect': {
      await selectOption(ctx.db, uid, 'hooks', c.id, e.id);
      const g = await listGenerated(ctx.db, uid, c.id);
      const h = g.hooks.find((x) => x.id === e.id);
      if (h) await firstHookSlide(h.text);
      return;
    }
    case 'slide': return updateSlideText(ctx.db, uid, c.id, e.id, { heading: e.heading, body: e.body });
    case 'caption': return updateText(ctx.db, uid, 'captions', c.id, e.id, e.text);
    case 'captionSelect': return selectOption(ctx.db, uid, 'captions', c.id, e.id);
    case 'ctaSelect': return selectOption(ctx.db, uid, 'ctas', c.id, e.id);
    case 'ctaToLast': {
      const g = await listGenerated(ctx.db, uid, c.id);
      const cta = g.ctas.find((x) => x.selected) ?? g.ctas[0];
      const last = g.slides[g.slides.length - 1];
      if (!cta || !last) throw new RepoError('not_found');
      return updateSlideText(ctx.db, uid, c.id, last.id, { heading: cta.text.slice(0, 600) });
    }
    case 'tags': { await updateContent(ctx.db, uid, c.id, { keywords: e.keywords.trim(), hashtags: normaliseHashtags(e.hashtags) }); return; }
    case 'slideStyle': return updateSlideStyle(ctx.db, uid, c.id, e.id, e.style);
    case 'styleToAll': {
      /* Reads the source slide's stored changes (the screen saves them first), so the result matches what is saved. */
      const g = await listGenerated(ctx.db, uid, c.id);
      if (!g.slides.some((s) => s.id === e.id)) throw new RepoError('not_found');
      const next = applyToAll(g.slides, e.id);
      await Promise.all(next.map((s, i) => (JSON.stringify(s.style) === JSON.stringify(g.slides[i]!.style) ? null : updateSlideStyle(ctx.db, uid, c.id, s.id, s.style))));
      return;
    }
  }
}

export type { Angle };
