/* Input validation for the Content Studio: posts, story, uploads, the angle choice, edits of generated text and the
   editor's per-slide style.
   Every server action and /api/v1 handler goes through these, so a native app gets the same rules. */
import { z } from 'zod';
import { FORMATS } from '@/shared/ai/schemas';
import { IMAGE_TYPES, MAX_FILE_BYTES, MAX_MEDIA, STORY_FIELDS, STORY_LIMITS, VIDEO_TYPES, type StoryField } from '@/lib/content';
import { OFFSET_RANGE, type SlideOverrides } from '@/lib/editor';
import { LookStyleSchema } from '@/lib/looks/schema';
import { Uuid, line, paragraph } from './common';

export const ContentFormat = z.enum(FORMATS);

export const ContentCreate = z.object({ format: ContentFormat.default('ig-carousel') });

/** Partial story: only the fields sent are changed. */
export const StoryPatch = z.object(
  Object.fromEntries(STORY_FIELDS.map((k) => [k, paragraph(STORY_LIMITS[k]).optional()])) as Record<StoryField, z.ZodOptional<ReturnType<typeof paragraph>>>,
).strict();

export const ContentPatch = z.object({
  title: line(160).optional(),
  format: ContentFormat.optional(),
  story: StoryPatch.optional(),
  lookId: Uuid.nullable().optional(),
}).strict();

const dim = z.number().int().min(1).max(20000);

/** One file the browser is about to upload. */
export const UploadRequest = z.object({
  name: line(255),
  type: z.enum([...IMAGE_TYPES, ...VIDEO_TYPES]),
  size: z.number().int().min(1).max(MAX_FILE_BYTES),
  width: dim.nullable().default(null),
  height: dim.nullable().default(null),
  /** The browser made a JPEG preview of this photo (images only). */
  preview: z.boolean().default(false),
}).strict();
export const UploadBatch = z.object({ files: z.array(UploadRequest).min(1).max(MAX_MEDIA) }).strict();

/** After the upload: the server re-derives every path from these ids and checks the stored objects. */
export const UploadConfirm = UploadRequest.extend({ mediaId: Uuid }).strict();

/* ---------- replacing a photo ---------- */

/** Show another photo of the same post on a slide. */
export const SlidePhoto = z.object({ slideId: Uuid, mediaId: Uuid }).strict();

/** What a replacement photo replaces: a photo of the post's list (every slide showing it follows), or one slide's photo. */
export const ReplaceTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('media'), mediaId: Uuid }).strict(),
  z.object({ kind: z.literal('slide'), slideId: Uuid }).strict(),
]);
/** A replacement is always a photo (videos are for a later phase). */
const ReplaceFile = UploadRequest.extend({ type: z.enum(IMAGE_TYPES) }).strict();
export const ReplacePrepare = z.object({ target: ReplaceTarget, file: ReplaceFile }).strict();
export const ReplaceConfirm = z.object({ target: ReplaceTarget, upload: ReplaceFile.extend({ mediaId: Uuid }).strict() }).strict();

export const MediaOrder = z.object({ ids: z.array(Uuid).min(1).max(MAX_MEDIA) }).strict()
  .refine((v) => new Set(v.ids).size === v.ids.length, { message: 'duplicate ids' });

export const AnglesRun = z.object({
  /** New angles even when there are some (the "New angles" button, or retry after a failure). */
  force: z.boolean().default(false),
  /** Run the photo analysis again after it failed. */
  retryAnalysis: z.boolean().default(false),
  /** Continue without the photo analysis (after it failed). */
  skipAnalysis: z.boolean().default(false),
}).strict();

export const GenerateRun = z.object({
  angleId: line(40).pipe(z.string().min(1)),
  lookId: Uuid.nullable().default(null),
}).strict();

/** A slide's own style changes (slides.style): any subset of a look's style, plus the fine vertical shift. Strict:
   unknown keys are refused, every value must be in range (fonts from the library, colours as #rrggbb). */
export const SlideStyle = z.object({
  ...LookStyleSchema.shape,
  offsetY: z.number().finite().min(OFFSET_RANGE.min).max(OFFSET_RANGE.max),
}).partial().strict();

const SLIDE_SHAPE = SlideStyle.shape;
/** Reads stored slide overrides leniently: valid keys are kept, anything else is dropped (older versions still open). */
export function parseSlideStyle(v: unknown): SlideOverrides {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(src)) {
    const field = (SLIDE_SHAPE as Record<string, z.ZodType>)[k];
    if (!field) continue;
    const r = field.safeParse(val);
    if (r.success && r.data !== undefined) out[k] = r.data;
  }
  return out as SlideOverrides;
}

const text = (max: number) => paragraph(max);
/** One edit on the generated content screen. Hooks are one line (line breaks become spaces). */
export const GeneratedEdit = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hook'), id: Uuid, text: line(300).pipe(z.string().min(1)) }).strict(),
  z.object({ kind: z.literal('hookSelect'), id: Uuid }).strict(),
  z.object({ kind: z.literal('slide'), id: Uuid, heading: text(600), body: text(1200) }).strict(),
  z.object({ kind: z.literal('caption'), id: Uuid, text: text(2200).pipe(z.string().min(1)) }).strict(),
  z.object({ kind: z.literal('captionSelect'), id: Uuid }).strict(),
  z.object({ kind: z.literal('ctaSelect'), id: Uuid }).strict(),
  z.object({ kind: z.literal('ctaToLast') }).strict(),
  z.object({ kind: z.literal('tags'), keywords: line(1000), hashtags: line(1000) }).strict(),
  /* Editor: a slide's own style changes (the whole set; {} resets the slide to the look). */
  z.object({ kind: z.literal('slideStyle'), id: Uuid, style: SlideStyle }).strict(),
  /* Editor: "apply this slide's style to all slides". */
  z.object({ kind: z.literal('styleToAll'), id: Uuid }).strict(),
]);
export type GeneratedEdit = z.infer<typeof GeneratedEdit>;
