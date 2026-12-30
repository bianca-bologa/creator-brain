import { z } from 'zod';
import { LOOK_CATEGORIES, PAIRING_IDS, PALETTE_IDS, STARTER_IDS, TREATMENT_IDS } from '@/lib/looks/blocks';
import { LookStyleSchema } from '@/lib/looks/schema';
import { line } from './common';

export const LookName = line(80).pipe(z.string().min(1));

export const LookPartsSchema = z.object({
  pairing: z.enum(PAIRING_IDS).nullable(),
  palette: z.enum(PALETTE_IDS).nullable(),
  treatment: z.enum(TREATMENT_IDS).nullable(),
}).strict();

/** A new look (from a starter, a copy, or the API). */
export const LookCreate = z.object({
  name: LookName,
  category: z.enum(LOOK_CATEGORIES).default('all'),
  templateId: z.enum(STARTER_IDS).nullable().default(null),
  parts: LookPartsSchema,
  style: LookStyleSchema,
}).strict();
export type LookCreate = z.infer<typeof LookCreate>;

/** Saving the Look builder. seenUpdatedAt is the version the editor started from (stale-write check). */
export const LookSave = z.object({
  name: LookName,
  category: z.enum(LOOK_CATEGORIES),
  parts: LookPartsSchema,
  style: LookStyleSchema,
  seenUpdatedAt: z.string().max(40),
}).strict();
export type LookSave = z.infer<typeof LookSave>;

export const StarterId = z.enum(STARTER_IDS);
