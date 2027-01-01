/* Checks the JSON schema cannot express, run on every result after schema validation. A result that breaks the
   contract (a photo missing or out of order, a caption kind twice, repeated slide text) is invalid_output and is
   retried. Small slips that have one right answer are corrected instead: the first slide's role and heading, the last
   slide's role, line breaks in hooks, hashtag spelling, an unknown "stronger angle" reference. */
import type { JobInput, JobKind, JobResult } from './contract.ts';
import { JobError } from './errors.ts';

const bad = () => new JobError('invalid_output');
const plain = (s: string) => s.replace(/\*/g, '').replace(/\s+/g, ' ').trim();

export function checkImageAnalysis(input: JobInput<'image_analysis'>, r: JobResult<'image_analysis'>): JobResult<'image_analysis'> {
  const ids = input.media.map((m) => m.mediaId);
  const got = r.images.map((x) => x.mediaId);
  if (got.length !== ids.length || new Set(got).size !== got.length || got.some((x) => !ids.includes(x))) throw bad();
  const order = r.suggestedOrder;
  const permutation = order.length === ids.length && new Set(order).size === order.length && order.every((x) => ids.includes(x));
  /* Keep the photos in the input order, which is the order of the images list. */
  const images = ids.map((id) => r.images.find((x) => x.mediaId === id)!);
  return { images, suggestedOrder: permutation ? order : ids };
}

export function checkAngles(r: JobResult<'angles'>): JobResult<'angles'> {
  const ids = r.angles.map((a) => a.id);
  if (new Set(ids).size !== ids.length || ids.some((x) => !x.trim())) throw bad();
  if (r.angles.filter((a) => !a.weak).length < 3) throw bad();
  const usable = new Set(r.angles.filter((a) => !a.weak).map((a) => a.id));
  return { angles: r.angles.map((a) => ({ ...a, betterId: a.weak && usable.has(a.betterId) ? a.betterId : '', better: a.weak ? a.better : '' })) };
}

export function normaliseHashtag(t: string): string {
  const core = t.replace(/^#+/, '').replace(/[\s#,]+/g, '');
  return core ? `#${core}` : '';
}

export function checkGenerate(input: JobInput<'generate'>, r: JobResult<'generate'>): JobResult<'generate'> {
  const ids = input.media.map((m) => m.mediaId);
  if (r.slides.length !== ids.length || r.slides.some((s, i) => s.mediaId !== ids[i])) throw bad();
  const kinds = r.captions.map((c) => c.kind).sort().join(',');
  if (kinds !== 'community,short,story') throw bad();
  const headings = r.slides.map((s) => plain(s.heading).toLowerCase()).filter(Boolean);
  if (new Set(headings).size !== headings.length) throw bad();

  const seen = new Set<string>();
  const hooks = r.hooks.map((h) => ({ ...h, text: h.text.replace(/\s*\n+\s*/g, ' ').trim() }))
    .filter((h) => { const k = h.text.toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  if (hooks.length < 5) throw bad();

  const n = r.slides.length;
  const slides = r.slides.map((s, i) => ({ ...s, role: i === 0 ? 'hook' as const : n > 1 && i === n - 1 ? 'cta' as const : s.role === 'hook' || s.role === 'cta' ? 'development' as const : s.role }));
  if (plain(slides[0]!.heading) !== hooks[0]!.text) slides[0] = { ...slides[0]!, heading: hooks[0]!.text };

  const hashtags = [...new Set(r.hashtags.map(normaliseHashtag).filter(Boolean))].slice(0, 8);
  const keywords = [...new Set(r.keywords.map((k) => k.trim()).filter(Boolean))].slice(0, 8);
  const order = ['short', 'story', 'community'];
  const captions = [...r.captions].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return { ...r, hooks, slides, captions, hashtags, keywords };
}

/* Reels: one line per hook, no repeats (within the answer, of the reel's existing items, or of the item being
   replaced), at most "count" items, tidy hashtags. An answer left with nothing new is invalid and retried. */
const key = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();

export function checkReelHooks(input: JobInput<'reel_hooks'>, r: JobResult<'reel_hooks'>): JobResult<'reel_hooks'> {
  const seen = new Set([...input.avoid, ...(input.replace ? [input.replace.text] : [])].map(key));
  const hooks = r.hooks.map((h) => ({ ...h, text: oneLine(h.text), spoken: oneLine(h.spoken) }))
    .filter((h) => { const k = key(h.text); if (!k || seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, input.count);
  if (!hooks.length) throw bad();
  return { hooks };
}

export function checkReelDescriptions(input: JobInput<'reel_descriptions'>, r: JobResult<'reel_descriptions'>): JobResult<'reel_descriptions'> {
  const start = (s: string) => key(s).slice(0, 300);
  const seen = new Set([...input.avoid, ...(input.replace ? [input.replace.text] : [])].map(start));
  const descriptions = r.descriptions.map((d) => ({ text: d.text.trim(), cta: oneLine(d.cta), hashtags: [...new Set(d.hashtags.map(normaliseHashtag).filter(Boolean))].slice(0, 10) }))
    .filter((d) => { const k = start(d.text); if (!k || seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, input.count);
  if (!descriptions.length) throw bad();
  return { descriptions };
}

/** Returns the result to store (possibly corrected), or throws JobError('invalid_output'). */
export function checkResult(kind: JobKind, input: unknown, result: Record<string, unknown>): Record<string, unknown> {
  switch (kind) {
    case 'image_analysis': return checkImageAnalysis(input as JobInput<'image_analysis'>, result as JobResult<'image_analysis'>);
    case 'angles': return checkAngles(result as JobResult<'angles'>);
    case 'generate': return checkGenerate(input as JobInput<'generate'>, result as JobResult<'generate'>);
    case 'reel_hooks': return checkReelHooks(input as JobInput<'reel_hooks'>, result as JobResult<'reel_hooks'>);
    case 'reel_descriptions': return checkReelDescriptions(input as JobInput<'reel_descriptions'>, result as JobResult<'reel_descriptions'>);
    default: return result;
  }
}
