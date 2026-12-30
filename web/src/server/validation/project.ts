import { z } from 'zod';
import { AUDIENCE_KEYS, OBJECTIVE_KEYS, PROFILE_KEYS } from '@/lib/onboarding';
import { PLATFORMS } from '@/shared/ai/schemas';
import { line, paragraph } from './common';

const answers = (keys: readonly string[]) =>
  z.object(Object.fromEntries(keys.map((k) => [k, paragraph(4000).optional()]))).strict();

export { AUDIENCE_KEYS, OBJECTIVE_KEYS, PROFILE_KEYS };

export const ProjectCreate = z.object({
  name: line(120).pipe(z.string().min(1)),
  creatorName: line(120).default(''),
  platform: z.enum(PLATFORMS).default('instagram'),
  lang: z.enum(['ro', 'en']).default('ro'),
});
export type ProjectCreate = z.infer<typeof ProjectCreate>;

const followers = z.union([z.literal('').transform(() => null), z.coerce.number().int().min(0).max(1_000_000_000)]).nullable();

export const ProjectUpdate = z.object({
  name: line(120).pipe(z.string().min(1)).optional(),
  creatorName: line(120).optional(),
  platform: z.enum(PLATFORMS).optional(),
  accountUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(300)]).optional(),
  followers: followers.optional(),
  country: line(80).optional(),
  primaryLanguage: line(80).optional(),
  accountStatus: z.enum(['new', 'growing', 'established']).optional(),
  profile: answers(PROFILE_KEYS).optional(),
  audience: answers(AUDIENCE_KEYS).optional(),
  objectives: answers(OBJECTIVE_KEYS).optional(),
  extra: paragraph(8000).optional(),
  onboardingStep: z.number().int().min(1).max(6).optional(),
  onboarded: z.boolean().optional(),
}).strict();
export type ProjectUpdate = z.infer<typeof ProjectUpdate>;

/** Answers to the AI follow-up questions: only ids that are already stored are touched (see repositories/projects). */
export const FollowupAnswers = z.object({
  answers: z.record(z.string().max(40), paragraph(2000)).default({}),
  skipped: z.array(z.string().max(40)).max(5).default([]),
}).strict();
export type FollowupAnswers = z.infer<typeof FollowupAnswers>;
