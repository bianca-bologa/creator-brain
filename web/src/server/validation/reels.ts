/* Input validation for reels: the brief (new reel and edits), item edits (text, spoken line, CTA, hashtags, saved) and
   the generate request. Server actions and /api/v1 handlers both go through these. */
import { z } from 'zod';
import { REEL_GOALS, REEL_LIMITS, REEL_TONES } from '@/shared/ai/schemas';
import { line, paragraph } from './common';

const tones = z.array(z.enum(REEL_TONES)).max(REEL_TONES.length).transform((t) => [...new Set(t)]);
const topic = line(REEL_LIMITS.topic).pipe(z.string().min(1));

export const ReelCreate = z.object({
  topic,
  videoNotes: paragraph(REEL_LIMITS.videoNotes).default(''),
  audience: paragraph(REEL_LIMITS.audience).default(''),
  tones: tones.default([]),
  toneNote: line(REEL_LIMITS.toneNote).default(''),
  goal: z.enum(REEL_GOALS).default('none'),
}).strict();
export type ReelCreate = z.infer<typeof ReelCreate>;

/** Only the fields sent are changed. */
export const ReelPatch = z.object({
  topic: topic.optional(),
  videoNotes: paragraph(REEL_LIMITS.videoNotes).optional(),
  audience: paragraph(REEL_LIMITS.audience).optional(),
  tones: tones.optional(),
  toneNote: line(REEL_LIMITS.toneNote).optional(),
  goal: z.enum(REEL_GOALS).optional(),
}).strict();
export type ReelPatch = z.infer<typeof ReelPatch>;

/** An edit of one item. The text fields that apply depend on the item's kind (checked by the service). */
export const ReelItemPatch = z.object({
  text: paragraph(REEL_LIMITS.description).pipe(z.string().min(1)).optional(),
  spoken: line(REEL_LIMITS.spoken).optional(),
  cta: line(REEL_LIMITS.cta).optional(),
  hashtags: line(REEL_LIMITS.hashtags).optional(),
  saved: z.boolean().optional(),
}).strict().refine((v) => Object.keys(v).length > 0, { message: 'empty edit' });
export type ReelItemPatch = z.infer<typeof ReelItemPatch>;

export const ReelGenerate = z.object({ kind: z.enum(['hooks', 'descriptions']) }).strict();
