/* Content Studio on the server: the Studio list, creating (or resuming) a post, the story, media uploads, reordering,
   removing and deleting. AI steps (analysis, angles, generated content) are in contentAi.ts.
   Uploads: the browser asks for signed upload URLs; the server picks every path from ids it has checked
   (<user>/<project>/<post>/<media id>.<ext>), the browser uploads straight to Storage, and the server then checks what
   arrived (it exists, type and size) before it records the media row. Originals are never changed. */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { MediaItem, StudioItem } from '@/lib/contentViews';
import { effectiveStyle, type SlideOverrides } from '@/lib/editor';
import { DEFAULT_STYLE, type LookStyle } from '@/lib/looks/style';
import {
  MAX_MEDIA, PREVIEW_MAX_BYTES, contentFolder, isImageType, isOwnMediaPath, originalPath, parseStory, previewPath, titleFromStory,
  type MediaType, type ResumeInfo, type Story,
} from '@/lib/content';
import type { Lang } from '@/types/db';
import type { AuthedContext } from '../auth/session';
import { RepoError } from '../repositories/errors';
import { getProject } from '../repositories/projects';
import {
  createContent, deleteContentRow, deleteMediaRow, getContent, insertMedia, listContent, listGenerated, listMedia, setMediaPosition, updateContent,
  type ContentView, type MediaView,
} from '../repositories/content';
import { listFolder, objectInfo, removeObjects, signedUploadUrl, signedUrls } from '../storage';
import { supabaseEnv } from '../env';
import { ContentCreate, ContentPatch, MediaOrder, UploadBatch, UploadConfirm } from '../validation/content';
import { Uuid } from '../validation/common';
import { loadLooks } from './looks';

/* ---------- looks ---------- */

export type LookChoice = { id: string; name: string; style: LookStyle };
export type LookContext = { looks: LookChoice[]; defaultLookId: string | null };

export async function lookContext(ctx: AuthedContext, projectId: string): Promise<LookContext> {
  const { looks, defaultLookId } = await loadLooks(ctx, projectId);
  return { looks: looks.map((l) => ({ id: l.id, name: l.name, style: l.style })), defaultLookId };
}

/** The post's look, else the project's default look, else the built-in default style. */
export function effectiveLook(lc: LookContext, lookId: string | null): { id: string | null; name: string | null; style: LookStyle } {
  const l = lc.looks.find((x) => x.id === lookId) ?? lc.looks.find((x) => x.id === lc.defaultLookId) ?? null;
  return l ? { id: l.id, name: l.name, style: l.style } : { id: null, name: null, style: DEFAULT_STYLE };
}

/* ---------- media for display ---------- */

export type { MediaItem, StudioItem };

/** The path a thumbnail draws: the preview when there is one (orientation applied, small), else an original photo. */
export const displayPath = (m: Pick<MediaView, 'kind' | 'previewPath' | 'storagePath' | 'mimeType'>) =>
  m.kind === 'image' ? (m.previewPath ?? (isImageType(m.mimeType) ? m.storagePath : null)) : null;

/** Media with short-lived signed URLs; storage paths stay on the server. */
export async function withUrls(ctx: AuthedContext, media: MediaView[], opts: { originals?: boolean } = {}): Promise<MediaItem[]> {
  const paths = media.flatMap((m) => [displayPath(m), opts.originals ? m.storagePath : null]).filter((p): p is string => !!p);
  const urls = await signedUrls(ctx.db, paths);
  return media.map(({ storagePath, previewPath: pp, ...m }) => {
    const shown = displayPath({ ...m, storagePath, previewPath: pp });
    return { ...m, previewUrl: shown ? urls[shown] ?? null : null, url: opts.originals ? urls[storagePath] ?? null : null };
  });
}

/* ---------- the Studio list ---------- */


export async function loadStudio(ctx: AuthedContext, projectId: string, limit = 100): Promise<StudioItem[]> {
  const [contents, lc] = await Promise.all([listContent(ctx.db, ctx.user.id, projectId, limit), lookContext(ctx, projectId)]);
  if (!contents.length) return [];
  const media = await listMedia(ctx.db, ctx.user.id, contents.map((c) => c.id));
  const firstOf = new Map<string, MediaView>();
  const count = new Map<string, number>();
  for (const m of media) {
    count.set(m.contentId, (count.get(m.contentId) ?? 0) + 1);
    if (!firstOf.has(m.contentId)) firstOf.set(m.contentId, m);
  }
  const urls = await signedUrls(ctx.db, [...firstOf.values()].map(displayPath).filter((p): p is string => !!p));
  /* The first slide's text of generated posts (one query per generated post, at most a few on a phone screen). */
  const firstSlides = new Map<string, { heading: string; body: string; style: SlideOverrides }>();
  await Promise.all(contents.filter((c) => c.generateJobId).slice(0, 30).map(async (c) => {
    const g = await listGenerated(ctx.db, ctx.user.id, c.id);
    const s = g.slides[0];
    if (s) firstSlides.set(c.id, { heading: s.heading, body: s.body, style: s.style });
  }));
  return contents.map((c) => {
    const first = firstOf.get(c.id);
    const shown = first ? displayPath(first) : null;
    const slide = firstSlides.get(c.id);
    return {
      id: c.id, title: c.title, format: c.format, status: c.status, updatedAt: c.updatedAt,
      mediaCount: count.get(c.id) ?? 0, hasStory: !!c.story.story.trim(), hasAngle: !!c.chosenAngle, generated: !!c.generatedAt,
      thumb: first ? { url: shown ? urls[shown] ?? null : null, video: first.kind === 'video', heading: slide?.heading ?? '', body: slide?.body ?? '', style: effectiveStyle(effectiveLook(lc, c.lookId).style, slide?.style) } : null,
      exportedAt: c.exportedAt,
    };
  });
}

/* ---------- create, load, change, delete a post ---------- */

const isEmptyDraft = (c: ContentView, mediaCount: number) =>
  c.status === 'draft' && mediaCount === 0 && !c.title && !Object.values(c.story).some((v) => v.trim()) && !c.angles.length && !c.generateJobId;

/** "Create new content": reuses the newest untouched draft of the project (no media, no story) instead of piling up empties. */
export async function createOrResumeDraft(ctx: AuthedContext, projectId: string, input: unknown, lang: Lang): Promise<ContentView> {
  const { format } = ContentCreate.parse(input);
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const recent = await listContent(ctx.db, ctx.user.id, project.id, 10);
  if (recent.length) {
    const media = await listMedia(ctx.db, ctx.user.id, recent.map((c) => c.id));
    const empty = recent.find((c) => isEmptyDraft(c, media.filter((m) => m.contentId === c.id).length));
    if (empty) return empty.format === format ? empty : updateContent(ctx.db, ctx.user.id, empty.id, { format });
  }
  return createContent(ctx.db, ctx.user.id, project.id, { format, lang, lookId: null });
}

export type PostData = { content: ContentView; projectId: string; media: MediaView[] };

/** A post of the signed-in user and its media (repositories check ownership). */
export async function loadPost(ctx: AuthedContext, contentId: string): Promise<PostData> {
  const content = await getContent(ctx.db, ctx.user.id, contentId);
  const media = await listMedia(ctx.db, ctx.user.id, content.id);
  return { content, projectId: content.projectId, media };
}

const storyChanged = (a: Story, b: Story) => (Object.keys(a) as (keyof Story)[]).some((k) => a[k].trim() !== b[k].trim());

/**
 * Saves the title, format, story fields or look. Changing the story makes earlier angles stale (they were written
 * for the old story), so they are cleared and the angles step writes new ones; generated content stays.
 */
export async function patchContent(ctx: AuthedContext, contentId: string, input: unknown): Promise<ContentView> {
  const p = ContentPatch.parse(input);
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  const next: Parameters<typeof updateContent>[3] = {};
  if (p.title !== undefined) next.title = p.title;
  if (p.format !== undefined) next.format = p.format;
  if (p.story) {
    const story = parseStory({ ...c.story, ...Object.fromEntries(Object.entries(p.story).filter(([, v]) => v !== undefined)) });
    if (storyChanged(story, c.story)) {
      next.story = story;
      if (c.angles.length) { next.angles = []; next.anglesJobId = null; }
    }
  }
  if (p.lookId !== undefined) {
    if (p.lookId !== null) {
      const lc = await lookContext(ctx, c.projectId);
      if (!lc.looks.some((l) => l.id === p.lookId)) throw new RepoError('not_found');
    }
    next.lookId = p.lookId;
  }
  return updateContent(ctx.db, ctx.user.id, c.id, next);
}

/** "See angles": the story must say something; an untitled post gets a working title from its first sentence. */
export async function submitStory(ctx: AuthedContext, contentId: string): Promise<ContentView> {
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  if (!c.story.story.trim()) throw new RepoError('conflict', 'story missing');
  if (!c.title.trim()) return updateContent(ctx.db, ctx.user.id, c.id, { title: titleFromStory(c.story.story) });
  return c;
}

/** Deletes a post, its media rows and every file in its folder (including uploads that never got a row). */
export async function deleteContent(ctx: AuthedContext, contentId: string): Promise<void> {
  const { content, media } = await loadPost(ctx, contentId);
  const folder = contentFolder({ userId: ctx.user.id, projectId: content.projectId, contentId: content.id });
  const paths = [...media.flatMap((m) => [m.storagePath, m.previewPath ?? '']), ...(await listFolder(ctx.db, folder))]
    .filter((p) => isOwnMediaPath(p, { userId: ctx.user.id, projectId: content.projectId, contentId: content.id }));
  await removeObjects(ctx.db, paths);
  await deleteContentRow(ctx.db, ctx.user.id, content.id);
}

/* ---------- uploads ---------- */

export type UploadTicket = { mediaId: string; original: string; preview: string | null };

/** Signed upload URLs for a batch of files. The paths are chosen here; the batch must fit the 10-item limit. */
export async function prepareUploads(ctx: AuthedContext, contentId: string, input: unknown): Promise<{ tickets: UploadTicket[]; apiKey: string }> {
  const { files } = UploadBatch.parse(input);
  const { content, media } = await loadPost(ctx, contentId);
  if (media.length + files.length > MAX_MEDIA) throw new RepoError('limit');
  const tickets: UploadTicket[] = [];
  for (const f of files) {
    const parts = { userId: ctx.user.id, projectId: content.projectId, contentId: content.id, mediaId: randomUUID() };
    const original = await signedUploadUrl(ctx.db, originalPath(parts, f.type));
    const preview = f.preview && isImageType(f.type) ? await signedUploadUrl(ctx.db, previewPath(parts)) : null;
    tickets.push({ mediaId: parts.mediaId, original: original.url, preview: preview?.url ?? null });
  }
  /* The publishable key is public (it is in every browser that uses Supabase); Storage's gateway expects it. */
  return { tickets, apiKey: supabaseEnv().key };
}

export type VerifiedUpload = { mediaId: string; storagePath: string; previewPath: string | null; byteSize: number };

/**
 * Checks an uploaded file of a post. The paths are derived again from the ids (never taken from the client), and the
 * stored object must exist with the declared type; its stored size is what counts. A bad or oversized preview is
 * dropped (the photo still works from the original); a file of the wrong type is removed.
 */
export async function verifyUpload(ctx: AuthedContext, content: ContentView, f: { mediaId: string; type: MediaType; preview: boolean }): Promise<VerifiedUpload> {
  const parts = { userId: ctx.user.id, projectId: content.projectId, contentId: content.id, mediaId: Uuid.parse(f.mediaId) };
  const orig = originalPath(parts, f.type);
  const info = await objectInfo(ctx.db, orig);
  if (!info) throw new RepoError('not_found', 'upload missing');
  if (info.contentType !== f.type) {
    await removeObjects(ctx.db, [orig]).catch(() => undefined);
    throw new RepoError('conflict', 'stored type differs');
  }
  let prev: string | null = null;
  if (f.preview && isImageType(f.type)) {
    const pp = previewPath(parts);
    const pi = await objectInfo(ctx.db, pp);
    if (pi && pi.contentType === 'image/jpeg' && pi.size <= PREVIEW_MAX_BYTES) prev = pp;
    else if (pi) await removeObjects(ctx.db, [pp]).catch(() => undefined);
  }
  return { mediaId: parts.mediaId, storagePath: orig, previewPath: prev, byteSize: info.size };
}

/** Records an uploaded file (checked by verifyUpload) at the end of the post's list. */
export async function confirmUpload(ctx: AuthedContext, contentId: string, input: unknown): Promise<MediaView> {
  const f = UploadConfirm.parse(input);
  const { content, media } = await loadPost(ctx, contentId);
  const existing = media.find((m) => m.id === f.mediaId);
  if (existing) return existing; // confirmed twice (a retry): same row
  const v = await verifyUpload(ctx, content, f);
  const position = media.reduce((m, x) => Math.max(m, x.position + 1), 0);
  try {
    return await insertMedia(ctx.db, ctx.user.id, {
      id: v.mediaId, contentId: content.id, kind: isImageType(f.type) ? 'image' : 'video', mimeType: f.type, byteSize: v.byteSize,
      width: f.width, height: f.height, position, name: f.name, storagePath: v.storagePath, previewPath: v.previewPath,
    });
  } catch (e) {
    /* A racing second confirm of the same upload: the first one recorded it, so keep the file. */
    const again = (await listMedia(ctx.db, ctx.user.id, content.id)).find((m) => m.id === v.mediaId);
    if (again) return again;
    /* Over the limit (a second tab uploaded too) or a database error: do not leave an orphan file behind. */
    await removeObjects(ctx.db, [v.storagePath, v.previewPath ?? '']).catch(() => undefined);
    throw e;
  }
}

/** Removes one media file: the row first (slides keep their text, their photo link becomes empty), then the files. */
export async function removeMedia(ctx: AuthedContext, contentId: string, mediaId: string): Promise<void> {
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  const m = await deleteMediaRow(ctx.db, ctx.user.id, c.id, mediaId);
  try { await removeObjects(ctx.db, [m.storagePath, m.previewPath ?? '']); } catch { console.error('[content] could not remove stored file; it is removed with the post'); }
}

/** Sets the order of a post's media. The ids must be exactly the post's media. */
export async function reorderMedia(ctx: AuthedContext, contentId: string, input: unknown): Promise<MediaView[]> {
  const { ids } = MediaOrder.parse(input);
  const { content, media } = await loadPost(ctx, contentId);
  const have = new Set(media.map((m) => m.id));
  if (ids.length !== have.size || ids.some((i) => !have.has(i))) throw new RepoError('conflict', 'media changed');
  await Promise.all(ids.map((mid, i) => (media.find((m) => m.id === mid)?.position === i ? null : setMediaPosition(ctx.db, ctx.user.id, content.id, mid, i))));
  return listMedia(ctx.db, ctx.user.id, content.id);
}

/** What the step bar and "Continue" need to know about a post. */
export const resumeInfoOf = (c: ContentView, mediaCount: number): ResumeInfo => ({
  id: c.id, hasStory: !!c.story.story.trim(), hasAngle: !!c.chosenAngle, generated: !!c.generatedAt, mediaCount,
});
