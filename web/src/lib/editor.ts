/* The editor's rules (prototype editorView), shared by the browser and the server. Pure and client-safe (no zod).
   A slide stores only what differs from the post's look (slides.style, "overrides"); what it is drawn with is the
   look plus those overrides. So switching the look restyles every slide, while a slide's own changes stay, and
   editing one slide never changes another unless "apply to all" is used. Besides the look's keys a slide may have
   offsetY: a fine vertical shift of the text block, in percent of the slide height. */
import { DEFAULT_STYLE, RANGES, type LookStyle, type StyleKey } from './looks/style';

/** Fine vertical position on top of the top / middle / bottom preset, in percent of the slide height. */
export const OFFSET_RANGE = { min: -40, max: 40, step: 1 } as const;

export type SlideStyle = LookStyle & { offsetY: number };
export type SlideOverrides = Partial<SlideStyle>;
export type OverrideKey = keyof SlideStyle;

/** Every key a slide may override: the look's keys and offsetY. */
export const OVERRIDE_KEYS = [...(Object.keys(DEFAULT_STYLE) as StyleKey[]), 'offsetY'] as readonly OverrideKey[];
const KEYS = new Set<string>(OVERRIDE_KEYS);

/** The style a slide is drawn with: defaults, the look, then the slide's own changes. */
export function effectiveStyle(look: Partial<LookStyle>, overrides: SlideOverrides | null | undefined): SlideStyle {
  return { ...DEFAULT_STYLE, offsetY: 0, ...look, ...(overrides ?? {}) };
}

const same = (a: unknown, b: unknown) => String(a) === String(b);

/**
 * Sets one value on a slide. A value equal to the look's is not stored (the slide follows the look again for that
 * key), so the count of "changes on this slide" stays honest.
 */
export function setOverride<K extends OverrideKey>(overrides: SlideOverrides, look: Partial<LookStyle>, key: K, value: SlideStyle[K]): SlideOverrides {
  const next: SlideOverrides = { ...overrides };
  const base = effectiveStyle(look, {})[key];
  if (same(base, value)) delete next[key];
  else (next as Record<string, unknown>)[key] = value;
  return next;
}

/** How many keys a slide changes. */
export const countOverrides = (o: SlideOverrides | null | undefined) => Object.keys(o ?? {}).filter((k) => KEYS.has(k)).length;

/**
 * "Apply this slide's style to all slides": every slide gets the source slide's changes; changes the other slides
 * have on keys the source does not touch are kept. Texts are not part of the style and never change.
 */
export function applyToAll<T extends { id: string; style: SlideOverrides }>(slides: readonly T[], sourceId: string): T[] {
  const src = slides.find((s) => s.id === sourceId);
  if (!src) return [...slides];
  return slides.map((s) => (s.id === sourceId ? s : { ...s, style: { ...s.style, ...src.style } }));
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const ENUMS: Partial<Record<OverrideKey, readonly string[]>> = {
  headStyle: ['normal', 'italic'], highlightStyle: ['none', 'marker', 'underline', 'color'], textBg: ['none', 'box', 'band', 'gradient'],
  position: ['top', 'center', 'bottom'], align: ['left', 'center', 'right'],
};
const BOOLS = new Set<OverrideKey>(['uppercase', 'border', 'legibility']);
const COLORS = new Set<OverrideKey>(['colorText', 'colorSecondary', 'colorAccent', 'highlightColor', 'highlightTextColor', 'bgColor']);
const WEIGHTS = new Set<OverrideKey>(['headWeight', 'bodyWeight']);
const FONTS = new Set<OverrideKey>(['fontPrimary', 'fontSecondary']);

/**
 * Reads stored overrides leniently in the browser (the server validates writes strictly): unknown keys and values
 * of the wrong kind are dropped, numbers are clamped to their ranges. A slide saved by an older version still opens.
 */
export function cleanOverrides(v: unknown): SlideOverrides {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(src)) {
    if (!KEYS.has(k)) continue;
    const key = k as OverrideKey;
    if (key === 'offsetY') { if (typeof val === 'number' && Number.isFinite(val)) out[k] = clamp(val, OFFSET_RANGE.min, OFFSET_RANGE.max); continue; }
    if (key in RANGES) { if (typeof val === 'number' && Number.isFinite(val)) { const r = RANGES[key as keyof typeof RANGES]; out[k] = clamp(val, r.min, r.max); } continue; }
    if (ENUMS[key]) { if (typeof val === 'string' && ENUMS[key]!.includes(val)) out[k] = val; continue; }
    if (BOOLS.has(key)) { if (typeof val === 'boolean') out[k] = val; continue; }
    if (COLORS.has(key)) { if (typeof val === 'string' && /^#[0-9a-f]{6}$/i.test(val)) out[k] = val.toLowerCase(); continue; }
    if (WEIGHTS.has(key)) { if (typeof val === 'number' && Number.isInteger(val) && val >= 100 && val <= 900 && val % 100 === 0) out[k] = val; continue; }
    if (FONTS.has(key)) { if (typeof val === 'string' && val.length <= 200) out[k] = val; continue; }
  }
  return out as SlideOverrides;
}

/** Text and style of every slide, for undo and redo. */
export type SlideSnapshot = { id: string; heading: string; body: string; style: SlideOverrides };

/**
 * A small undo history: snapshots of all slides. Edits that follow each other quickly (typing, dragging a slider)
 * are one step. Pure: returns the next history; the screen keeps it in state.
 */
export type History = { past: SlideSnapshot[][]; future: SlideSnapshot[][]; at: number };
export const HISTORY_LIMIT = 50;
export const emptyHistory = (): History => ({ past: [], future: [], at: 0 });

/** Records the state before an edit; skipped when the previous edit was less than `mergeMs` ago. */
export function record(h: History, before: SlideSnapshot[], now: number, mergeMs = 800): History {
  if (h.past.length && now - h.at < mergeMs) return { ...h, at: now, future: [] };
  return { past: [...h.past, before].slice(-HISTORY_LIMIT), future: [], at: now };
}
export function undo(h: History, current: SlideSnapshot[]): { history: History; state: SlideSnapshot[] } | null {
  const prev = h.past[h.past.length - 1];
  if (!prev) return null;
  return { history: { past: h.past.slice(0, -1), future: [current, ...h.future], at: 0 }, state: prev };
}
export function redo(h: History, current: SlideSnapshot[]): { history: History; state: SlideSnapshot[] } | null {
  const next = h.future[0];
  if (!next) return null;
  return { history: { past: [...h.past, current], future: h.future.slice(1), at: 0 }, state: next };
}

/** Which slides differ between two snapshots, and in what (text, style or both). */
export function changedSlides(a: SlideSnapshot[], b: SlideSnapshot[]): { id: string; text: boolean; style: boolean }[] {
  const byId = new Map(a.map((s) => [s.id, s]));
  return b.flatMap((s) => {
    const o = byId.get(s.id);
    if (!o) return [];
    const text = o.heading !== s.heading || o.body !== s.body;
    const style = JSON.stringify(o.style) !== JSON.stringify(s.style);
    return text || style ? [{ id: s.id, text, style }] : [];
  });
}
