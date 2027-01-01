/* Content Studio rules shared by the server and the browser (prototype views-content.js, data.js FORMATS). Pure and
   client-safe: formats, what may be uploaded, where uploads live in Storage, which step a post resumes at. */
import type { FORMATS as FORMAT_IDS, JobKind } from '@/shared/ai/schemas';

export type FormatId = (typeof FORMAT_IDS)[number];
export type Format = { id: FormatId; w: number; h: number; video: boolean };

export const FORMATS: readonly Format[] = [
  { id: 'ig-post', w: 1080, h: 1350, video: false },
  { id: 'ig-carousel', w: 1080, h: 1350, video: false },
  { id: 'ig-story', w: 1080, h: 1920, video: false },
  { id: 'ig-reel', w: 1080, h: 1920, video: true },
  { id: 'tiktok', w: 1080, h: 1920, video: true },
  { id: 'yt-short', w: 1080, h: 1920, video: true },
];
export const DEFAULT_FORMAT: FormatId = 'ig-carousel';
export const format = (id: string | null | undefined): Format => FORMATS.find((f) => f.id === id) ?? FORMATS[1]!;
export const isFormatId = (v: unknown): v is FormatId => typeof v === 'string' && FORMATS.some((f) => f.id === v);

/* ---------- uploads ---------- */

/** The media bucket's limit (web/supabase/migrations/..._storage.sql). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** A carousel holds at most 10 items (also a database trigger). */
export const MAX_MEDIA = 10;
/** The preview the browser makes of each photo: JPEG, long side at most this, never above PREVIEW_MAX_BYTES. */
export const PREVIEW_MAX_SIDE = 1600;
export const PREVIEW_MAX_BYTES = 3 * 1024 * 1024;

/** Photos the AI and every browser can read. HEIC is converted to JPEG by iPhones when picked in a browser. */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Videos are stored for a later phase (video editing and export are Phase 3). */
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export type VideoType = (typeof VIDEO_TYPES)[number];
export type MediaType = ImageType | VideoType;
export const isImageType = (t: string): t is ImageType => (IMAGE_TYPES as readonly string[]).includes(t);
export const isVideoType = (t: string): t is VideoType => (VIDEO_TYPES as readonly string[]).includes(t);
export const isMediaType = (t: string): t is MediaType => isImageType(t) || isVideoType(t);

const EXT: Record<MediaType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

/** Some browsers leave file.type empty (or say image/jpg); the extension then decides. */
export function mediaTypeOf(file: { type: string; name: string }): MediaType | null {
  const t = file.type.toLowerCase();
  if (t === 'image/jpg') return 'image/jpeg';
  if (isMediaType(t)) return t;
  if (t) return null;
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const byExt: Record<string, MediaType> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime' };
  return byExt[ext] ?? null;
}

export type FileProblem = { name: string; problem: 'type' | 'size' | 'max' | 'empty'; mb?: number };

/** Client-side check before uploading; the server and the bucket check again. */
export function checkFiles<F extends { name: string; type: string; size: number }>(files: F[], existing: number): { ok: (F & { mediaType: MediaType })[]; problems: FileProblem[] } {
  const ok: (F & { mediaType: MediaType })[] = [];
  const problems: FileProblem[] = [];
  for (const f of files) {
    const mediaType = mediaTypeOf(f);
    if (!mediaType) { problems.push({ name: f.name, problem: 'type' }); continue; }
    if (f.size <= 0) { problems.push({ name: f.name, problem: 'empty' }); continue; }
    if (f.size > MAX_FILE_BYTES) { problems.push({ name: f.name, problem: 'size', mb: Math.round(f.size / 1048576) }); continue; }
    if (existing + ok.length >= MAX_MEDIA) { problems.push({ name: f.name, problem: 'max' }); continue; }
    ok.push(Object.assign(f, { mediaType }));
  }
  return { ok, problems };
}

/* ---------- storage paths ----------
   Originals:  <user_id>/<project_id>/<content_id>/<media_id>.<ext>
   Previews:   <user_id>/<project_id>/<content_id>/<media_id>.preview.jpg
   The server builds every path from ids it has checked; a path sent by a client is never used. */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATH_RE = new RegExp(`^(${UUID})/(${UUID})/(${UUID})/(${UUID})\\.(jpg|png|webp|mp4|mov|preview\\.jpg)$`);

export type MediaPathParts = { userId: string; projectId: string; contentId: string; mediaId: string };
export const contentFolder = (p: Omit<MediaPathParts, 'mediaId'>) => `${p.userId}/${p.projectId}/${p.contentId}`;
export const originalPath = (p: MediaPathParts, type: MediaType) => `${contentFolder(p)}/${p.mediaId}.${EXT[type]}`;
export const previewPath = (p: MediaPathParts) => `${contentFolder(p)}/${p.mediaId}.preview.jpg`;

/** Parses a storage path of this app; null for anything else (other shapes, traversal, upper-case ids). */
export function parseMediaPath(path: string): (MediaPathParts & { ext: string; preview: boolean }) | null {
  const m = PATH_RE.exec(path);
  if (!m) return null;
  return { userId: m[1]!, projectId: m[2]!, contentId: m[3]!, mediaId: m[4]!, ext: m[5]!, preview: m[5] === 'preview.jpg' };
}

/** True when `path` is exactly where this post's media file (or its preview) must live. */
export function isOwnMediaPath(path: string, p: Omit<MediaPathParts, 'mediaId'>): boolean {
  const parts = parseMediaPath(path);
  return !!parts && parts.userId === p.userId && parts.projectId === p.projectId && parts.contentId === p.contentId;
}

/* ---------- steps ---------- */

export const STEPS = ['media', 'story', 'angles', 'content', 'editor', 'preview', 'export'] as const;
export type Step = (typeof STEPS)[number];

export type ResumeInfo = { id: string; hasStory: boolean; hasAngle: boolean; generated: boolean; mediaCount: number };

/** Where "Continue" opens a post (prototype resumeHref): generated posts (also exported ones) open the editor, where
   every slide is still editable; earlier posts open the first step that is not done. */
export function resumeHref(c: ResumeInfo): string {
  if (c.generated) return `/studio/${c.id}/editor`;
  if (c.hasAngle) return `/studio/${c.id}/content`;
  if (c.hasStory) return `/studio/${c.id}/angles`;
  if (c.mediaCount > 0) return `/studio/${c.id}/story`;
  return `/studio/${c.id}/media`;
}

/** Which steps can be opened from the step bar. */
export function reachableSteps(c: Omit<ResumeInfo, 'id'>): Record<Step, boolean> {
  return { media: true, story: c.mediaCount > 0 || c.hasStory, angles: c.hasStory, content: c.hasAngle || c.generated, editor: c.generated, preview: c.generated, export: c.generated };
}

export const stepHref = (id: string, s: Step) => `/studio/${id}/${s}`;

export type StepState = 'current' | 'done' | 'open' | 'locked';

/**
 * How the step bar shows each step: the one being worked on, done (its part of the post exists: photos, story, a
 * chosen angle, generated content; design, preview and export count once the person has moved past them), open
 * (can be opened, not done yet) or locked (cannot be opened yet).
 */
export function stepStates(c: Omit<ResumeInfo, 'id'>, current: Step): Record<Step, StepState> {
  const ok = reachableSteps(c);
  const at = STEPS.indexOf(current);
  const made: Partial<Record<Step, boolean>> = { media: c.mediaCount > 0, story: c.hasStory, angles: c.hasAngle, content: c.generated };
  return Object.fromEntries(STEPS.map((s, i) => {
    if (s === current) return [s, 'current'];
    const done = made[s] ?? (i < at && ok[s]);
    return [s, done && ok[s] ? 'done' : ok[s] ? 'open' : 'locked'];
  })) as Record<Step, StepState>;
}

/** The job kinds of the content pipeline, in order. */
export const CONTENT_JOBS: readonly JobKind[] = ['image_analysis', 'angles', 'generate'];

/* ---------- story ---------- */

export const STORY_FIELDS = ['story', 'happened', 'emotion', 'message', 'reaction', 'particular', 'instructions'] as const;
export type StoryField = (typeof STORY_FIELDS)[number];
export type Story = Record<StoryField, string>;
export const STORY_LIMITS: Record<StoryField, number> = { story: 6000, happened: 2000, emotion: 500, message: 1000, reaction: 500, particular: 2000, instructions: 2000 };

export function parseStory(v: unknown): Story {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(STORY_FIELDS.map((k) => [k, typeof o[k] === 'string' ? (o[k] as string).slice(0, STORY_LIMITS[k]) : ''])) as Story;
}

/** A working title from the first sentence of the story (prototype story submit), at most 48 characters. */
export function titleFromStory(story: string): string {
  const first = story
    .replace(/^(these|this) (pictures?|photos?) (were|was) taken\s*/i, '')
    .replace(/^(pozele|fotografiile|poza) (sunt|au fost facute|e)\s*/i, '')
    .split(/[.!?\n]/)[0] ?? '';
  const t = first.trim();
  if (t.length <= 48) return t;
  const cut = t.slice(0, 48);
  const sp = cut.lastIndexOf(' ');
  return (sp > 20 ? cut.slice(0, sp) : cut).replace(/[,;:]$/, '') + '…';
}

/* ---------- generated content ---------- */

/** Photos changed after generating: the slides no longer match the photos in order. */
export function mediaChanged(slideMediaIds: (string | null)[], imageIds: string[]): boolean {
  if (!slideMediaIds.length) return false;
  return slideMediaIds.length !== imageIds.length || slideMediaIds.some((id, i) => id !== imageIds[i]);
}

/** Hashtags as the creator types them: "#a #b, c" -> "#a #b #c" (no spaces inside a tag, at most 30). */
export function normaliseHashtags(s: string): string {
  return s.split(/[\s,]+/).map((x) => x.replace(/^#+/, '').trim()).filter(Boolean).slice(0, 30).map((x) => `#${x}`).join(' ');
}
