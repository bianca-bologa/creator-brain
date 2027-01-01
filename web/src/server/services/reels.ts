/* Reels (Part 3): a reel lives in a project and needs nothing else (no onboarding, strategy, look or photo). Creating
   one queues a batch of hooks and a batch of descriptions; "Generate more" queues another batch; "Regenerate" on an
   item queues a job for that item only. A job is only its kind and ids (project, reel, item): the worker reads the
   reel, the project, the approved strategy and the reel's items from the owner's rows itself. Finished jobs are
   applied here, exactly once, by apply_reel_job(). */
import 'server-only';
import { normaliseHashtags } from '@/lib/content';
import { REEL_LIMITS, type ReelItemKind, type ReelItemView, type ReelListItem, type ReelView } from '@/lib/reels';
import type { Lang } from '@/shared/ai/schemas';
import { AI } from '../ai';
import type { AuthedContext } from '../auth/session';
import type { AiJobView } from '../repositories/aiJobs';
import { RepoError } from '../repositories/errors';
import { getProject } from '../repositories/projects';
import {
  applyReelJob, countReelItems, deleteReelRow, getReel, insertReel, latestJobStatuses, listReelItems, listReelJobs, listReels, updateReel, updateReelItem,
  type ItemWrite, type ReelJob,
} from '../repositories/reels';
import { ReelCreate, ReelGenerate, ReelItemPatch, ReelPatch } from '../validation/reels';
import { approvedStrategy } from './strategy';

const active = (j: AiJobView | null | undefined): boolean => !!j && (j.status === 'queued' || j.status === 'running');
const jobKind = (k: ReelItemKind) => (k === 'hook' ? 'reel_hooks' : 'reel_descriptions');

/* ---------- list ---------- */

export async function loadReelList(ctx: AuthedContext, projectId: string): Promise<ReelListItem[]> {
  const reels = await listReels(ctx.db, ctx.user.id, projectId);
  const ids = reels.map((r) => r.id);
  const [counts, jobs] = await Promise.all([countReelItems(ctx.db, ctx.user.id, ids), latestJobStatuses(ctx.db, ctx.user.id, ids)]);
  return reels.map((r) => {
    const c = counts.get(r.id) ?? { hooks: 0, descriptions: 0, saved: 0 };
    const statuses = jobs.get(r.id) ?? [];
    /* A finished job is applied when the reel is opened, so "done" already counts as ready. */
    const status = statuses.some((s) => s === 'queued' || s === 'running') ? 'generating'
      : r.status === 'ready' || c.hooks + c.descriptions > 0 || statuses.includes('done') ? 'ready'
        : statuses[0] === 'error' ? 'failed' : 'draft';
    return { id: r.id, topic: r.topic, status, ...c, createdAt: r.createdAt };
  });
}

/* ---------- create, edit, delete ---------- */

/** Creates a reel in one of the user's projects and queues its first hooks and descriptions, in the app language. */
export async function createReel(ctx: AuthedContext, projectId: string, input: unknown, lang: Lang): Promise<{ reel: ReelView; queued: boolean }> {
  const w = ReelCreate.parse(input);
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const reel = await insertReel(ctx.db, ctx.user.id, project.id, { ...w, lang });
  try {
    await AI.reelHooks(ctx, { projectId: reel.projectId, reelId: reel.id, lang: reel.lang });
    await AI.reelDescriptions(ctx, { projectId: reel.projectId, reelId: reel.id, lang: reel.lang });
    return { reel, queued: true };
  } catch (e) {
    /* The reel is kept (the queue is full, for example); its page offers "Generate". */
    if (!(e instanceof RepoError)) throw e;
    return { reel, queued: false };
  }
}

export async function patchReel(ctx: AuthedContext, reelId: string, input: unknown): Promise<ReelView> {
  return updateReel(ctx.db, ctx.user.id, reelId, ReelPatch.parse(input));
}

export async function deleteReel(ctx: AuthedContext, reelId: string): Promise<void> {
  await deleteReelRow(ctx.db, ctx.user.id, reelId);
}

/* ---------- the reel screen ---------- */

export type ReelState = {
  reel: ReelView;
  items: ReelItemView[];
  /** Batch jobs to show per kind: waiting, running, or failed (and not applied). */
  jobs: { hooks: AiJobView | null; descriptions: AiJobView | null };
  /** Single-item jobs to show, by item id: waiting, running or failed. */
  itemJobs: Record<string, AiJobView>;
  /** Applying a finished job failed (shown; retried on the next load). */
  applyFailed: boolean;
  strategyApproved: boolean;
};

const latestBatch = (jobs: ReelJob[], kind: 'reel_hooks' | 'reel_descriptions') => jobs.find((j) => j.kind === kind && !j.itemId) ?? null;
const latestPerItem = (jobs: ReelJob[]) => {
  const m = new Map<string, ReelJob>();
  for (const j of jobs) if (j.itemId && !m.has(j.itemId)) m.set(j.itemId, j);
  return m;
};

/** Loads a reel and applies its finished jobs that are not applied yet (each at most once; see apply_reel_job). */
export async function loadReel(ctx: AuthedContext, reelId: string): Promise<ReelState> {
  let reel = await getReel(ctx.db, ctx.user.id, reelId);
  const [firstItems, jobs] = await Promise.all([listReelItems(ctx.db, ctx.user.id, reel.id), listReelJobs(ctx.db, ctx.user.id, reel.id)]);
  let items = firstItems;
  const hooksJob = latestBatch(jobs, 'reel_hooks');
  const descJob = latestBatch(jobs, 'reel_descriptions');
  const perItem = latestPerItem(jobs);

  /* Single-item jobs first: a batch applied after them skips any text they just wrote (apply_reel_job dedupes). */
  const pending: AiJobView[] = [];
  for (const [itemId, j] of perItem) {
    const it = items.find((i) => i.id === itemId);
    if (it && j.status === 'done' && j.result && it.aiJobId !== j.id) pending.push(j);
  }
  if (hooksJob?.status === 'done' && hooksJob.result && reel.hooksJobId !== hooksJob.id) pending.push(hooksJob);
  if (descJob?.status === 'done' && descJob.result && reel.descriptionsJobId !== descJob.id) pending.push(descJob);
  let applyFailed = false;
  for (const j of pending) {
    try { reel = await applyReelJob(ctx.db, ctx.user.id, reel.id, j.id); } catch (e) {
      if (!(e instanceof RepoError)) throw e;
      applyFailed = true;
      console.error('[reels] applying a job failed:', e.code);
    }
  }
  if (pending.length) items = await listReelItems(ctx.db, ctx.user.id, reel.id, { fresh: true });

  const shown = (j: AiJobView | null, applied: string | null) => (j && (active(j) || (j.status === 'error' && applied !== j.id)) ? j : null);
  const itemJobs: Record<string, AiJobView> = {};
  for (const [itemId, j] of perItem) {
    const it = items.find((i) => i.id === itemId);
    if (it && (active(j) || (j.status === 'error' && it.aiJobId !== j.id))) itemJobs[itemId] = j;
  }
  const strat = await approvedStrategy(ctx, reel.projectId);
  return {
    reel, items,
    jobs: { hooks: shown(hooksJob, reel.hooksJobId), descriptions: shown(descJob, reel.descriptionsJobId) },
    itemJobs, applyFailed, strategyApproved: !!strat.approved,
  };
}

/** "Generate" / "Generate more": a new batch of hooks or descriptions. A waiting or running batch is reused. */
export async function generateReelItems(ctx: AuthedContext, reelId: string, input: unknown): Promise<AiJobView> {
  const { kind } = ReelGenerate.parse(input);
  const reel = await getReel(ctx.db, ctx.user.id, reelId);
  const jk = kind === 'hooks' ? 'reel_hooks' : 'reel_descriptions';
  const last = latestBatch(await listReelJobs(ctx.db, ctx.user.id, reel.id), jk);
  if (last && active(last)) return last;
  const items = await listReelItems(ctx.db, ctx.user.id, reel.id);
  if (items.filter((i) => i.kind === (kind === 'hooks' ? 'hook' : 'description')).length >= REEL_LIMITS.perKind) throw new RepoError('limit', 'reel full');
  const t = { projectId: reel.projectId, reelId: reel.id, lang: reel.lang };
  return kind === 'hooks' ? AI.reelHooks(ctx, t) : AI.reelDescriptions(ctx, t);
}

/** "Regenerate" on one item: a new alternative replaces it; the others stay. A waiting or running job is reused. */
export async function regenerateReelItem(ctx: AuthedContext, reelId: string, itemId: string): Promise<AiJobView> {
  const reel = await getReel(ctx.db, ctx.user.id, reelId);
  const item = (await listReelItems(ctx.db, ctx.user.id, reel.id)).find((i) => i.id === itemId);
  if (!item) throw new RepoError('not_found');
  const last = latestPerItem(await listReelJobs(ctx.db, ctx.user.id, reel.id)).get(item.id);
  if (last && active(last)) return last;
  const t = { projectId: reel.projectId, reelId: reel.id, reelItemId: item.id, lang: reel.lang };
  return jobKind(item.kind) === 'reel_hooks' ? AI.reelHooks(ctx, t) : AI.reelDescriptions(ctx, t);
}

/** An edit of one item (text, spoken line, CTA, hashtags) and/or saving it. Editing text marks it as edited. */
export async function editReelItem(ctx: AuthedContext, reelId: string, itemId: string, input: unknown): Promise<ReelItemView> {
  const e = ReelItemPatch.parse(input);
  const item = (await listReelItems(ctx.db, ctx.user.id, reelId)).find((i) => i.id === itemId);
  if (!item) throw new RepoError('not_found');
  const w: ItemWrite = {};
  if (item.kind === 'hook') {
    if (e.cta !== undefined || e.hashtags !== undefined) throw new RepoError('conflict', 'not a description');
    if (e.text !== undefined) {
      const t = e.text.replace(/\s*\n+\s*/g, ' ').trim();
      if (!t || t.length > REEL_LIMITS.hook) throw new RepoError('conflict', 'hook length');
      w.text = t;
    }
    if (e.spoken !== undefined) w.spoken = e.spoken;
  } else {
    if (e.spoken !== undefined) throw new RepoError('conflict', 'not a hook');
    if (e.text !== undefined) w.text = e.text;
    if (e.cta !== undefined) w.cta = e.cta;
    if (e.hashtags !== undefined) w.hashtags = normaliseHashtags(e.hashtags).slice(0, REEL_LIMITS.hashtags);
  }
  if (Object.keys(w).length) w.source = 'edited';
  if (e.saved !== undefined) w.saved = e.saved;
  return updateReelItem(ctx.db, ctx.user.id, reelId, item.id, w);
}
