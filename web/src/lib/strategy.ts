/* The Creator Strategy Document as stored in strategies.sections: the 14 sections (prd.md section 3, step 6), each
   with the section text, what the creator said (facts) and the AI hypothesis, kept apart. The pillars section also
   carries the structured pillars (name, share, why, series, ideas) that the dashboard and later content jobs use.
   Same shape as the prototype (prototype/js/ai.js strategy()). Pure and client-safe. */
import { STRATEGY_SECTIONS, type StrategyResult } from '@/shared/ai/schemas';

export type SectionKey = (typeof STRATEGY_SECTIONS)[number];
export const SECTION_KEYS = STRATEGY_SECTIONS;
export const isSectionKey = (k: unknown): k is SectionKey => typeof k === 'string' && (STRATEGY_SECTIONS as readonly string[]).includes(k);

export type Pillar = { name: string; share: number; why: string; series: string; ideas: string[] };
export type DocSection = { body: string; said: string; hypothesis: string };
export type StrategyDoc = Record<SectionKey, DocSection> & { pillars: DocSection & { pillars: Pillar[] } };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Shares rounded to whole percents that add up to exactly 100 (the model is asked to, but arithmetic is ours). */
export function normaliseShares(shares: number[]): number[] {
  const clean = shares.map((s) => (Number.isFinite(s) && s > 0 ? s : 0));
  const total = clean.reduce((a, b) => a + b, 0);
  if (!clean.length) return [];
  if (!total) return clean.map((_, i) => Math.floor(100 / clean.length) + (i < 100 % clean.length ? 1 : 0));
  const raw = clean.map((s) => (s / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; out[i] = (out[i] ?? 0) + 1; left--; }
  return out;
}

export function parsePillars(raw: unknown): Pillar[] {
  if (!Array.isArray(raw)) return [];
  const ps = raw.flatMap((x) => {
    const o = obj(x);
    const name = str(o.name).trim();
    if (!name) return [];
    return [{ name, share: Number(o.share) || 0, why: str(o.why), series: str(o.series), ideas: Array.isArray(o.ideas) ? o.ideas.filter((i): i is string => typeof i === 'string').slice(0, 5) : [] }];
  }).slice(0, 5);
  const shares = normaliseShares(ps.map((p) => p.share));
  return ps.map((p, i) => ({ ...p, share: shares[i] ?? 0 }));
}

/** Reads a stored document leniently: missing sections become empty, unknown keys are dropped. */
export function parseDoc(raw: unknown): StrategyDoc {
  const o = obj(raw);
  const doc = {} as Record<SectionKey, DocSection>;
  for (const k of SECTION_KEYS) {
    const s = obj(o[k]);
    doc[k] = { body: str(s.body), said: str(s.said), hypothesis: str(s.hypothesis) };
  }
  return { ...doc, pillars: { ...doc.pillars, pillars: parsePillars(obj(o.pillars).pillars) } };
}

/** A strategy job result becomes a document. */
export function docFromResult(r: StrategyResult): StrategyDoc {
  const doc = parseDoc(r.sections);
  doc.pillars = { ...doc.pillars, pillars: parsePillars(r.pillars) };
  return doc;
}

/** Sections whose content differs between two versions (for "Changed: ..." in the version history). */
export function changedSections(prev: StrategyDoc | null, next: StrategyDoc): SectionKey[] | 'first' {
  if (!prev) return 'first';
  return SECTION_KEYS.filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
}

/** The approved strategy as the compact summary later content jobs receive (section id -> text). */
export function strategySummary(doc: StrategyDoc): Partial<Record<SectionKey, string>> {
  const out: Partial<Record<SectionKey, string>> = {};
  for (const k of SECTION_KEYS) {
    const s = doc[k];
    const text = [s.said && `Said: ${s.said}`, s.body, s.hypothesis && `Hypothesis: ${s.hypothesis}`].filter(Boolean).join('\n');
    if (text) out[k] = text.slice(0, 6000);
  }
  return out;
}

/** The first paragraph of the positioning section (dashboard). */
export const positioningLine = (doc: StrategyDoc) => doc.positioning.body.split('\n').map((l) => l.trim()).find(Boolean) ?? '';

/** One approved (or since archived) version in the history, with the sections changed from the version before. */
export type HistoryEntry = { id: string; version: number; status: 'approved' | 'archived'; approvedAt: string | null; changes: SectionKey[] | 'first' };
