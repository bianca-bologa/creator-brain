/* Reels data: reels, their generated items (hooks and descriptions) and their AI jobs. Every query filters on user_id
   explicitly in addition to RLS, ids are validated, and stored rows are read leniently. Applying a finished reel job
   is one database function (apply_reel_job), so it is atomic and idempotent. */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { REEL_GOALS, REEL_TONES, type ReelGoal, type ReelItemView, type ReelTone, type ReelView } from '@/lib/reels';
import type { AiJobRow, Database, Lang, ReelItemRow, ReelRow } from '@/types/db';
import { Uuid } from '../validation/common';
import type { ReelCreate, ReelPatch } from '../validation/reels';
import { toView, type AiJobView } from './aiJobs';
import { RepoError, fromPostgrest } from './errors';

type Db = SupabaseClient<Database>;

const id = (v: string) => { const p = Uuid.safeParse(v); if (!p.success) throw new RepoError('not_found'); return p.data; };
const uidOf = (v: string) => Uuid.parse(v);

export const toReelView = (r: ReelRow): ReelView => ({
  id: r.id, projectId: r.project_id, topic: r.topic, videoNotes: r.video_notes, audience: r.audience,
  tones: (Array.isArray(r.tones) ? r.tones : []).filter((t): t is ReelTone => (REEL_TONES as readonly string[]).includes(t)),
  toneNote: r.tone_note, goal: (REEL_GOALS as readonly string[]).includes(r.goal) ? (r.goal as ReelGoal) : 'none',
  lang: r.lang, status: r.status, hooksJobId: r.hooks_job_id ?? null, descriptionsJobId: r.descriptions_job_id ?? null,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export const toItemView = (r: ReelItemRow): ReelItemView => ({
  id: r.id, kind: r.kind, position: r.position, text: r.text, spoken: r.spoken, type: r.type, cta: r.cta, hashtags: r.hashtags,
  saved: r.saved, source: r.source, aiJobId: r.ai_job_id ?? null, lang: r.lang,
});

/* ---------- reels ---------- */

/** A project's reels, newest first. */
export async function listReels(db: Db, userId: string, projectId: string, limit = 100): Promise<ReelView[]> {
  const { data, error } = await db.from('reels').select('*').eq('user_id', uidOf(userId)).eq('project_id', id(projectId))
    .order('created_at', { ascending: false }).limit(Math.min(Math.max(1, limit), 300));
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as ReelRow[]).map(toReelView);
}

export async function getReel(db: Db, userId: string, reelId: string): Promise<ReelView> {
  const { data, error } = await db.from('reels').select('*').eq('user_id', uidOf(userId)).eq('id', id(reelId)).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toReelView(data as ReelRow);
}

export async function insertReel(db: Db, userId: string, projectId: string, w: ReelCreate & { lang: Lang }): Promise<ReelView> {
  const { data, error } = await db.from('reels').insert({
    user_id: uidOf(userId), project_id: id(projectId), topic: w.topic, video_notes: w.videoNotes, audience: w.audience,
    tones: w.tones, tone_note: w.toneNote, goal: w.goal, lang: w.lang,
  }).select('*').single();
  if (error) throw fromPostgrest(error);
  return toReelView(data as ReelRow);
}

export async function updateReel(db: Db, userId: string, reelId: string, w: ReelPatch): Promise<ReelView> {
  const patch: Database['public']['Tables']['reels']['Update'] = {};
  if (w.topic !== undefined) patch.topic = w.topic;
  if (w.videoNotes !== undefined) patch.video_notes = w.videoNotes;
  if (w.audience !== undefined) patch.audience = w.audience;
  if (w.tones !== undefined) patch.tones = w.tones;
  if (w.toneNote !== undefined) patch.tone_note = w.toneNote;
  if (w.goal !== undefined) patch.goal = w.goal;
  if (!Object.keys(patch).length) return getReel(db, userId, reelId);
  const { data, error } = await db.from('reels').update(patch).eq('user_id', uidOf(userId)).eq('id', id(reelId)).select('*').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toReelView(data as ReelRow);
}

export async function deleteReelRow(db: Db, userId: string, reelId: string): Promise<void> {
  const { data, error } = await db.from('reels').delete().eq('user_id', uidOf(userId)).eq('id', id(reelId)).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}

/* ---------- items ---------- */

/** fresh: read again within the same render (after applying a job). Identical GET requests are memoized during a
    server render, so without it the second read would return the first response; a signal opts out. */
export async function listReelItems(db: Db, userId: string, reelId: string, opts: { fresh?: boolean } = {}): Promise<ReelItemView[]> {
  let q = db.from('reel_items').select('*').eq('user_id', uidOf(userId)).eq('reel_id', id(reelId))
    .order('kind', { ascending: true }).order('position', { ascending: true }).limit(100);
  if (opts.fresh) q = q.abortSignal(new AbortController().signal);
  const { data, error } = await q;
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as ReelItemRow[]).map(toItemView);
}

/** Item counts of several reels (for the list): hooks, descriptions and saved items per reel. */
export async function countReelItems(db: Db, userId: string, reelIds: string[]): Promise<Map<string, { hooks: number; descriptions: number; saved: number }>> {
  const out = new Map<string, { hooks: number; descriptions: number; saved: number }>();
  const ids = reelIds.map(id);
  if (!ids.length) return out;
  const { data, error } = await db.from('reel_items').select('reel_id, kind, saved').eq('user_id', uidOf(userId)).in('reel_id', ids).limit(20000);
  if (error) throw fromPostgrest(error);
  for (const r of (data ?? []) as Pick<ReelItemRow, 'reel_id' | 'kind' | 'saved'>[]) {
    const c = out.get(r.reel_id) ?? { hooks: 0, descriptions: 0, saved: 0 };
    if (r.kind === 'hook') c.hooks++; else c.descriptions++;
    if (r.saved) c.saved++;
    out.set(r.reel_id, c);
  }
  return out;
}

export type ItemWrite = Partial<Pick<ReelItemRow, 'text' | 'spoken' | 'cta' | 'hashtags' | 'saved' | 'source'>>;

export async function updateReelItem(db: Db, userId: string, reelId: string, itemId: string, w: ItemWrite): Promise<ReelItemView> {
  const { data, error } = await db.from('reel_items').update(w).eq('user_id', uidOf(userId)).eq('reel_id', id(reelId)).eq('id', id(itemId)).select('*').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toItemView(data as ReelItemRow);
}

/* ---------- jobs ---------- */

const JOB_COLUMNS = 'id, kind, status, lang, created_at, finished_at, attempts, error, result, reel_item_id';
export type ReelJob = AiJobView & { itemId: string | null };

/** The reel's recent jobs, newest first (batches and single-item regenerations). */
export async function listReelJobs(db: Db, userId: string, reelId: string, limit = 100): Promise<ReelJob[]> {
  const { data, error } = await db.from('ai_jobs').select(JOB_COLUMNS).eq('user_id', uidOf(userId)).eq('reel_id', id(reelId))
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as AiJobRow[]).map((r) => ({ ...toView(r), itemId: r.reel_item_id ?? null }));
}

/** The latest job status of several reels (for the list). */
export async function latestJobStatuses(db: Db, userId: string, reelIds: string[]): Promise<Map<string, AiJobRow['status'][]>> {
  const out = new Map<string, AiJobRow['status'][]>();
  const ids = reelIds.map(id);
  if (!ids.length) return out;
  const { data, error } = await db.from('ai_jobs').select('reel_id, status, created_at').eq('user_id', uidOf(userId)).in('reel_id', ids)
    .order('created_at', { ascending: false }).limit(2000);
  if (error) throw fromPostgrest(error);
  for (const r of (data ?? []) as Pick<AiJobRow, 'reel_id' | 'status'>[]) {
    if (!r.reel_id) continue;
    out.set(r.reel_id, [...(out.get(r.reel_id) ?? []), r.status]);
  }
  return out;
}

/** Applies a finished reel job (idempotent; an older job never replaces a newer one). */
export async function applyReelJob(db: Db, userId: string, reelId: string, jobId: string): Promise<ReelView> {
  uidOf(userId);
  const { data, error } = await db.rpc('apply_reel_job', { p_reel_id: id(reelId), p_job_id: id(jobId) });
  if (error) throw error.code === 'P0002' ? new RepoError('not_found') : fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toReelView(data as ReelRow);
}
