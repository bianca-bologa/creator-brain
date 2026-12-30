import { z } from 'zod';
import { SECTION_KEYS } from '@/lib/strategy';
import { paragraph } from './common';

const Section = z.object({ body: paragraph(4000), said: paragraph(2000), hypothesis: paragraph(2000) });
const Pillar = z.object({
  name: paragraph(80).pipe(z.string().min(1)), share: z.number().int().min(0).max(100),
  why: paragraph(400), series: paragraph(200), ideas: z.array(paragraph(200)).max(5),
});

/** A whole strategy document before it is stored (strategies.sections). */
export const StrategyDocInput = z.object({
  ...Object.fromEntries(SECTION_KEYS.filter((k) => k !== 'pillars').map((k) => [k, Section])) as Record<Exclude<(typeof SECTION_KEYS)[number], 'pillars'>, typeof Section>,
  pillars: Section.extend({ pillars: z.array(Pillar).max(5) }),
}).strict();

/** One section edited by the creator. Fields left out keep their current text. */
export const SectionEdit = z.object({
  section: z.enum(SECTION_KEYS),
  body: paragraph(4000),
  said: paragraph(2000).optional(),
  hypothesis: paragraph(2000).optional(),
}).strict();
export type SectionEdit = z.infer<typeof SectionEdit>;
