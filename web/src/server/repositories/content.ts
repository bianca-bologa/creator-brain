/* Content Studio data: posts (content_projects), their media (media_assets) and the generated hooks, slides, captions
   and CTAs. Every query filters on user_id explicitly in addition to RLS, ids are validated, and stored JSON is read
   leniently (a post saved by an older version still opens). Applying a finished generate job is one database
   function (apply_generate_job), so it is atomic and idempotent. */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { parseStory, type Story } from '@/lib/content';
import { AnglesResult, ImageAnalysisResult, type JobKind } from '@/shared/ai/schemas';
import type { CaptionRow, ContentProjectRow, CtaRow, Database, HookRow, Json, Lang, MediaAssetRow, SlideRow } from '@/types/db';
import { Uuid } from '../validation/common';
import type { SlideOverrides } from '@/lib/editor';
import { ContentFormat, SlideStyle, parseSlideStyle } from '../validation/content';
import { toView, type AiJobView } from './aiJobs';
import { RepoError, fromPostgrest } from './errors';

type Db = SupabaseClient<Database>;

import type { Angle, CaptionView, CtaView, Generated, HookView, PhotoAnalysis, SlideView } from '@/lib/contentViews';

export type { Angle, CaptionView, CtaView, Generated, HookView, PhotoAnalysis, SlideView };
const AngleSchema = AnglesResult.shape.angles.element;

export type ContentView = {
  id: string;
  projectId: string;
  title: string;
  format: ContentProjectRow['format'];
  status: ContentProjectRow['status'];
  story: Story;
  angles: Angle[];
  chosenAngle: Angle | null;
  lookId: string | null;
  hashtags: string;
  keywords: string;
  lang: Lang;
  generatedAt: string | null;
  exportedAt: string | null;
  analysisJobId: string | null;
  anglesJobId: string | null;
  generateJobId: string | null;
  createdAt: string;
  updatedAt: string;
};

const id = (v: string) => { const p = Uuid.safeParse(v); if (!p.success) throw new RepoError('not_found'); return p.data; };
const uidOf = (v: string) => Uuid.parse(v);

const parseAngles = (v: unknown): Angle[] => (Array.isArray(v) ? v.flatMap((a) => { const r = AngleSchema.safeParse(a); return r.success ? [r.data] : []; }) : []);
const parseAngle = (v: unknown): Angle | null => { const r = AngleSchema.safeParse(v); return r.success ? r.data : null; };

export const toContentView = (r: ContentProjectRow): ContentView => ({
  id: r.id, projectId: r.project_id, title: r.title, format: ContentFormat.safeParse(r.format).success ? r.format : 'ig-carousel', status: r.status,
  story: parseStory(r.story), angles: parseAngles(r.angles), chosenAngle: parseAngle(r.chosen_angle), lookId: r.look_id,
  hashtags: r.hashtags, keywords: r.keywords, lang: r.lang, generatedAt: r.generated_at, exportedAt: r.exported_at ?? null,
  analysisJobId: r.analysis_job_id ?? null, anglesJobId: r.angles_job_id ?? null, generateJobId: r.generate_job_id ?? null,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

/* ---------- posts ---------- */

export async function listContent(db: Db, userId: string, projectId: string, limit = 100): Promise<ContentView[]> {
  const { data, error } = await db.from('content_projects').select('*').eq('user_id', uidOf(userId)).eq('project_id', id(projectId))
    .order('updated_at', { ascending: false }).limit(Math.min(Math.max(1, limit), 200));
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as ContentProjectRow[]).map(toContentView);
}

export async function getContent(db: Db, userId: string, contentId: string): Promise<ContentView> {
  const { data, error } = await db.from('content_projects').select('*').eq('user_id', uidOf(userId)).eq('id', id(contentId)).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toContentView(data as ContentProjectRow);
}

export async function createContent(db: Db, userId: string, projectId: string, w: { format: ContentProjectRow['format']; lang: Lang; lookId: string | null }): Promise<ContentView> {
  const { data, error } = await db.from('content_projects').insert({
    user_id: uidOf(userId), project_id: id(projectId), format: ContentFormat.parse(w.format), lang: w.lang, look_id: w.lookId ? id(w.lookId) : null,
  }).select('*').single();
  if (error) throw fromPostgrest(error);
  return toContentView(data as ContentProjectRow);
}

export type ContentWrite = Partial<{
  title: string; format: ContentProjectRow['format']; story: Story; angles: Angle[]; chosenAngle: Angle | null; lookId: string | null;
  hashtags: string; keywords: string; analysisJobId: string | null; anglesJobId: string | null;
}>;

export async function updateContent(db: Db, userId: string, contentId: string, w: ContentWrite): Promise<ContentView> {
  const patch: Database['public']['Tables']['content_projects']['Update'] = {};
  if (w.title !== undefined) patch.title = w.title.slice(0, 160);
  if (w.format !== undefined) patch.format = ContentFormat.parse(w.format);
  if (w.story !== undefined) patch.story = parseStory(w.story) as unknown as Json;
  if (w.angles !== undefined) patch.angles = w.angles as unknown as Json;
  if (w.chosenAngle !== undefined) patch.chosen_angle = w.chosenAngle as unknown as Json;
  if (w.lookId !== undefined) patch.look_id = w.lookId ? id(w.lookId) : null;
  if (w.hashtags !== undefined) patch.hashtags = w.hashtags.slice(0, 1000);
  if (w.keywords !== undefined) patch.keywords = w.keywords.slice(0, 1000);
  if (w.analysisJobId !== undefined) patch.analysis_job_id = w.analysisJobId ? id(w.analysisJobId) : null;
  if (w.anglesJobId !== undefined) patch.angles_job_id = w.anglesJobId ? id(w.anglesJobId) : null;
  if (!Object.keys(patch).length) return getContent(db, userId, contentId);
  const { data, error } = await db.from('content_projects').update(patch).eq('user_id', uidOf(userId)).eq('id', id(contentId)).select('*').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toContentView(data as ContentProjectRow);
}

export async function deleteContentRow(db: Db, userId: string, contentId: string): Promise<void> {
  const { data, error } = await db.from('content_projects').delete().eq('user_id', uidOf(userId)).eq('id', id(contentId)).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}

/* ---------- media ---------- */

export type MediaView = {
  id: string;
  contentId: string;
  kind: 'image' | 'video';
  mimeType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  position: number;
  name: string;
  storagePath: string;
  previewPath: string | null;
  analysis: PhotoAnalysis | null;
};

const AnalysisSchema = ImageAnalysisResult.shape.images.element.omit({ mediaId: true }).extend({
  order: z.number().int().min(0).max(20).nullable().default(null),
  mode: z.enum(['mock', 'claude']).default('claude'),
});

export const toMediaView = (r: MediaAssetRow): MediaView => {
  const a = r.analysis ? AnalysisSchema.safeParse(r.analysis) : null;
  return {
    id: r.id, contentId: r.content_project_id, kind: r.kind, mimeType: r.mime_type, byteSize: Number(r.byte_size), width: r.width, height: r.height,
    position: r.position, name: r.original_name, storagePath: r.storage_path, previewPath: r.preview_path ?? null, analysis: a?.success ? a.data : null,
  };
};

/** One post's media in order, or several posts' (for the Studio list). */
export async function listMedia(db: Db, userId: string, contentIds: string | string[]): Promise<MediaView[]> {
  const ids = (Array.isArray(contentIds) ? contentIds : [contentIds]).map(id);
  if (!ids.length) return [];
  const { data, error } = await db.from('media_assets').select('*').eq('user_id', uidOf(userId)).in('content_project_id', ids)
    .order('content_project_id', { ascending: true }).order('position', { ascending: true }).limit(1000);
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as MediaAssetRow[]).map(toMediaView);
}

export type MediaInsert = {
  id: string; contentId: string; kind: 'image' | 'video'; mimeType: string; byteSize: number; width: number | null; height: number | null;
  position: number; name: string; storagePath: string; previewPath: string | null;
};

export async function insertMedia(db: Db, userId: string, m: MediaInsert): Promise<MediaView> {
  const { data, error } = await db.from('media_assets').insert({
    id: id(m.id), user_id: uidOf(userId), content_project_id: id(m.contentId), kind: m.kind, mime_type: m.mimeType, byte_size: m.byteSize,
    width: m.width, height: m.height, position: m.position, original_name: m.name.slice(0, 255), storage_path: m.storagePath, preview_path: m.previewPath,
  }).select('*').single();
  if (error) throw fromPostgrest(error);
  return toMediaView(data as MediaAssetRow);
}

export async function deleteMediaRow(db: Db, userId: string, contentId: string, mediaId: string): Promise<MediaView> {
  const { data, error } = await db.from('media_assets').delete().eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('id', id(mediaId)).select('*');
  if (error) throw fromPostgrest(error);
  const row = (data as MediaAssetRow[] | null)?.[0];
  if (!row) throw new RepoError('not_found');
  return toMediaView(row);
}

export async function setMediaPosition(db: Db, userId: string, contentId: string, mediaId: string, position: number): Promise<void> {
  const { error } = await db.from('media_assets').update({ position: Math.max(0, Math.trunc(position)) })
    .eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('id', id(mediaId));
  if (error) throw fromPostgrest(error);
}

export async function setMediaAnalysis(db: Db, userId: string, contentId: string, mediaId: string, analysis: PhotoAnalysis): Promise<void> {
  const { error } = await db.from('media_assets').update({ analysis: AnalysisSchema.parse(analysis) as unknown as Json })
    .eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('id', id(mediaId));
  if (error) throw fromPostgrest(error);
}

/* ---------- AI jobs of a post ---------- */

const JOB_COLUMNS = 'id, kind, status, lang, created_at, finished_at, attempts, error, result';

/** The latest job of a kind for a post, or null. */
export async function latestContentJob(db: Db, userId: string, contentId: string, kind: JobKind): Promise<AiJobView | null> {
  const { data, error } = await db.from('ai_jobs').select(JOB_COLUMNS).eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('kind', kind)
    .order('created_at', { ascending: false }).limit(1);
  if (error) throw fromPostgrest(error);
  const row = (data as Parameters<typeof toView>[0][] | null)?.[0];
  return row ? toView(row) : null;
}

/* ---------- generated content ---------- */


export async function listGenerated(db: Db, userId: string, contentId: string): Promise<Generated> {
  const uid = uidOf(userId), cid = id(contentId);
  const [h, s, c, a] = await Promise.all([
    db.from('hooks').select('*').eq('user_id', uid).eq('content_project_id', cid).order('position', { ascending: true }).limit(50),
    db.from('slides').select('*').eq('user_id', uid).eq('content_project_id', cid).order('position', { ascending: true }).limit(50),
    db.from('captions').select('*').eq('user_id', uid).eq('content_project_id', cid).order('position', { ascending: true }).limit(50),
    db.from('ctas').select('*').eq('user_id', uid).eq('content_project_id', cid).order('position', { ascending: true }).limit(50),
  ]);
  for (const r of [h, s, c, a]) if (r.error) throw fromPostgrest(r.error);
  return {
    hooks: ((h.data ?? []) as HookRow[]).map((r) => ({ id: r.id, position: r.position, text: r.text, type: r.type, why: r.why, selected: r.selected, lang: r.lang })),
    slides: ((s.data ?? []) as SlideRow[]).map((r) => ({ id: r.id, position: r.position, mediaId: r.media_asset_id, role: r.role, heading: r.heading, body: r.body, style: parseSlideStyle(r.style), lang: r.lang })),
    captions: ((c.data ?? []) as CaptionRow[]).map((r) => ({ id: r.id, position: r.position, kind: r.kind, text: r.text, selected: r.selected, lang: r.lang })),
    ctas: ((a.data ?? []) as CtaRow[]).map((r) => ({ id: r.id, position: r.position, type: r.type, text: r.text, selected: r.selected, lang: r.lang })),
  };
}

/** Applies a finished generate job (idempotent; an older job never replaces a newer one). */
export async function applyGenerateJob(db: Db, userId: string, contentId: string, jobId: string): Promise<ContentView> {
  uidOf(userId);
  const { data, error } = await db.rpc('apply_generate_job', { p_content_id: id(contentId), p_job_id: id(jobId) });
  if (error) throw error.code === 'P0002' ? new RepoError('not_found') : fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toContentView(data as ContentProjectRow);
}

type TextTable = 'hooks' | 'captions';
export async function updateText(db: Db, userId: string, table: TextTable, contentId: string, rowId: string, text: string): Promise<void> {
  const { data, error } = await db.from(table).update({ text }).eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('id', id(rowId)).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}

export async function updateSlideText(db: Db, userId: string, contentId: string, slideId: string, w: { heading?: string; body?: string }): Promise<void> {
  const patch: { heading?: string; body?: string } = {};
  if (w.heading !== undefined) patch.heading = w.heading;
  if (w.body !== undefined) patch.body = w.body;
  const { data, error } = await db.from('slides').update(patch).eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('id', id(slideId)).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}

/** Makes one option the selected one: clears the current selection first (at most one per post, unique index). */
export async function selectOption(db: Db, userId: string, table: 'hooks' | 'captions' | 'ctas', contentId: string, rowId: string): Promise<void> {
  const uid = uidOf(userId), cid = id(contentId), rid = id(rowId);
  const exists = await db.from(table).select('id').eq('user_id', uid).eq('content_project_id', cid).eq('id', rid).maybeSingle();
  if (exists.error) throw fromPostgrest(exists.error);
  if (!exists.data) throw new RepoError('not_found');
  const clear = await db.from(table).update({ selected: false }).eq('user_id', uid).eq('content_project_id', cid).eq('selected', true);
  if (clear.error) throw fromPostgrest(clear.error);
  const set = await db.from(table).update({ selected: true }).eq('user_id', uid).eq('content_project_id', cid).eq('id', rid);
  if (set.error) throw fromPostgrest(set.error);
}

/** Points slides of a post at one of its photos (or none). The caller checks that the photo belongs to the post; the
    composite foreign key (media_asset_id, user_id) already refuses another user's photo. */
export async function setSlidesMedia(db: Db, userId: string, contentId: string, slideIds: string[], mediaId: string | null): Promise<void> {
  const ids = slideIds.map(id);
  if (!ids.length) return;
  const { data, error } = await db.from('slides').update({ media_asset_id: mediaId ? id(mediaId) : null })
    .eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).in('id', ids).select('id');
  if (error) throw fromPostgrest(error);
  if ((data?.length ?? 0) !== new Set(ids).size) throw new RepoError('not_found');
}

/** Replaces a slide's own style changes ({} = follow the look again). Validated strictly. */
export async function updateSlideStyle(db: Db, userId: string, contentId: string, slideId: string, style: SlideOverrides): Promise<void> {
  const clean = SlideStyle.parse(style);
  const { data, error } = await db.from('slides').update({ style: clean as unknown as Json })
    .eq('user_id', uidOf(userId)).eq('content_project_id', id(contentId)).eq('id', id(slideId)).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}

/** Marks a post as exported (the Studio list shows it); editing stays possible. */
export async function markExported(db: Db, userId: string, contentId: string, at: Date = new Date()): Promise<ContentView> {
  const { data, error } = await db.from('content_projects').update({ status: 'exported', exported_at: at.toISOString() })
    .eq('user_id', uidOf(userId)).eq('id', id(contentId)).select('*').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toContentView(data as ContentProjectRow);
}
