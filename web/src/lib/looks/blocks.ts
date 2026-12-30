/* The building blocks of a look (prototype/js/data.js): font pairings, colour palettes, text styles ("treatments")
   and the curated starter looks that combine them. Names and descriptions come from the message files
   (pairing.<id>.name, palette.<id>.name, treatment.<id>.name/desc, template.<id>.name/desc); the English words in
   comments are only reading aids. Look categories are stored as ids (lookcat.<id>). Pure and client-safe. */
import { fontValue } from './fonts';
import { DEFAULT_STYLE, type LookParts, type LookStyle } from './style';


export type Pairing = { id: string; head: string; body: string; style: Partial<LookStyle> };
export type Palette = { id: string; style: Pick<LookStyle, 'colorText' | 'colorSecondary' | 'colorAccent' | 'bgColor' | 'highlightColor' | 'highlightTextColor'> };
export type Treatment = { id: string; style: Partial<LookStyle> };
export type Starter = { id: string; parts: { pairing: string; palette: string; treatment: string }; style: LookStyle };

const P = (id: string, head: string, body: string, s: Partial<LookStyle> = {}): Pairing => ({
  id, head, body,
  style: { fontPrimary: fontValue(head), fontSecondary: fontValue(body), headWeight: 600, headStyle: 'normal', bodyWeight: 400, uppercase: false, letterSpacing: 0, lineHeight: 1.08, headSize: 84, ...s },
});
export const PAIRINGS: readonly Pairing[] = [
  P('editorial', 'Fraunces', 'Inter', { headWeight: 500 }), // Editorial
  P('editorial-italic', 'Fraunces', 'Inter', { headWeight: 400, headStyle: 'italic', headSize: 90 }),
  P('fashion', 'Bodoni 72', 'Avenir Next', { headWeight: 400, uppercase: true, letterSpacing: 3, headSize: 96 }),
  P('classic', 'Baskerville', 'Seravek', { headWeight: 400, headSize: 82 }),
  P('modern', 'Inter', 'Inter', { headWeight: 700, lineHeight: 1.04, headSize: 78, letterSpacing: -1 }),
  P('friendly', 'Plus Jakarta Sans', 'Plus Jakarta Sans', { headWeight: 800, bodyWeight: 500, headSize: 80 }),
  P('headline', 'DIN Condensed', 'Inter', { headWeight: 700, uppercase: true, lineHeight: 0.95, headSize: 132, bodyWeight: 500 }),
  P('poster', 'Impact', 'Helvetica Neue', { headWeight: 400, uppercase: true, lineHeight: 0.98, headSize: 128, bodyWeight: 700 }),
  P('geometric', 'Futura', 'Avenir Next', { headWeight: 700, headSize: 84 }),
  P('signature', 'SignPainter', 'Futura', { headWeight: 400, headSize: 120, lineHeight: 1, bodyWeight: 500 }),
  P('diary', 'American Typewriter', 'American Typewriter', { headWeight: 400, headSize: 58, lineHeight: 1.2 }),
  P('note', 'Bradley Hand', 'Avenir Next', { headWeight: 700, headSize: 84, lineHeight: 1.1 }),
  P('luxe', 'Bodoni 72', 'Avenir Next', { headWeight: 400, headStyle: 'italic', headSize: 92 }),
  P('retro', 'Rockwell', 'Avenir Next', { headWeight: 700, headSize: 80 }),
  P('sport', 'Avenir Next Condensed', 'Avenir Next Condensed', { headWeight: 800, headStyle: 'italic', uppercase: true, lineHeight: 0.98, headSize: 104, bodyWeight: 600 }),
  P('fresh', 'Iowan Old Style', 'Seravek', { headWeight: 600, headSize: 82 }),
  P('subtitle', 'Avenir Next', 'Avenir Next', { headWeight: 500, uppercase: true, letterSpacing: 6, headSize: 56, lineHeight: 1.25 }),
];

const C = (id: string, colorText: string, colorSecondary: string, colorAccent: string, bgColor: string, highlightColor: string, highlightTextColor: string): Palette =>
  ({ id, style: { colorText, colorSecondary, colorAccent, bgColor, highlightColor, highlightTextColor } });
export const PALETTES: readonly Palette[] = [
  C('white', '#ffffff', '#f2efea', '#ffffff', '#111111', '#f5d76e', '#111111'),
  C('ink', '#1d1b19', '#3a3631', '#1d1b19', '#fbf8f2', '#f3c9b5', '#1d1b19'),
  C('sunrise', '#fff4e6', '#ffe8d1', '#f6a57c', '#3b1f14', '#ffb48a', '#3b1f14'),
  C('pool', '#ffffff', '#e6f6fb', '#7fd3ea', '#0b4f73', '#7fd3ea', '#06283a'),
  C('neon', '#ffffff', '#e9e9e9', '#c6ff3d', '#0b0b0b', '#c6ff3d', '#0b0b0b'),
  C('candy', '#1a1033', '#2b1d4d', '#ff8fc2', '#ff8fc2', '#3d1fff', '#ffffff'),
  C('terracotta', '#fff7f0', '#fbe6d8', '#d9774f', '#7a2e1d', '#e8a07a', '#3b140b'),
  C('navygold', '#f7f1e8', '#e9e0d0', '#c9a96e', '#14213d', '#d8b878', '#14213d'),
  C('forest', '#f2f5ef', '#dfe8d8', '#9cc28a', '#1f3324', '#cfe3a8', '#1f3324'),
  C('film', '#ffe8c2', '#f3d9b1', '#ff9a5a', '#2a1a0a', '#ff9a5a', '#2a1a0a'),
  C('blush', '#3b2430', '#5a3a48', '#e8a7b9', '#fde9ef', '#f6c9d6', '#3b2430'),
  C('magenta', '#ffffff', '#ffe3f2', '#e6007e', '#e6007e', '#ffffff', '#e6007e'),
  C('mono', '#111111', '#333333', '#111111', '#ffffff', '#111111', '#ffffff'),
  C('electric', '#ffffff', '#dfe3ff', '#4d5bff', '#1b1f5e', '#ffd23f', '#1b1f5e'),
];

const X = (id: string, s: Partial<LookStyle>): Treatment => ({ id, style: { textBg: 'none', highlightStyle: 'underline', border: false, shadow: 0, radius: 16, padding: 36, bgOpacity: 0.55, ...s } });
export const TREATMENTS: readonly Treatment[] = [
  X('clean', { shadow: 0.3 }), // text straight on the photo
  X('marker', { highlightStyle: 'marker', shadow: 0.35 }),
  X('card', { textBg: 'box', radius: 28, bgOpacity: 0.55, highlightStyle: 'color' }),
  X('panel', { textBg: 'box', radius: 0, bgOpacity: 1, highlightStyle: 'underline' }),
  X('bands', { textBg: 'band', radius: 4, bgOpacity: 0.92, padding: 18, highlightStyle: 'marker' }),
  X('fade', { textBg: 'gradient', bgOpacity: 0.85, shadow: 0.15, highlightStyle: 'color' }),
  X('framed', { border: true, shadow: 0.3, highlightStyle: 'color' }),
  X('note', { textBg: 'box', radius: 6, bgOpacity: 0.95, padding: 40, highlightStyle: 'marker' }),
  X('sticker', { textBg: 'box', radius: 44, bgOpacity: 1, padding: 34, highlightStyle: 'color' }),
];

export const pairing = (id: string | null | undefined) => PAIRINGS.find((x) => x.id === id);
export const palette = (id: string | null | undefined) => PALETTES.find((x) => x.id === id);
export const treatment = (id: string | null | undefined) => TREATMENTS.find((x) => x.id === id);

/** Default style, then the pairing, palette and text style, then layout overrides. */
export function compose(pid: string, cid: string, tid: string, layout: Partial<LookStyle> = {}): LookStyle {
  return { ...DEFAULT_STYLE, ...(pairing(pid) ?? PAIRINGS[0]!).style, ...(palette(cid) ?? PALETTES[0]!).style, ...(treatment(tid) ?? TREATMENTS[0]!).style, ...layout } as LookStyle;
}

const T = (id: string, pid: string, cid: string, tid: string, layout: Partial<LookStyle> = {}): Starter => ({ id, parts: { pairing: pid, palette: cid, treatment: tid }, style: compose(pid, cid, tid, layout) });
/** The starter looks (prd.md 4.2), in display order. */
export const STARTERS: readonly Starter[] = [
  T('minimal-editorial', 'editorial', 'white', 'clean'),
  T('bold-typography', 'headline', 'white', 'marker', { position: 'center', align: 'center' }),
  T('modern-lifestyle', 'friendly', 'white', 'card'),
  T('magazine', 'fashion', 'white', 'framed', { position: 'top', align: 'center' }),
  T('sporty', 'sport', 'neon', 'bands'),
  T('playful', 'friendly', 'candy', 'sticker', { position: 'center', align: 'center' }),
  T('minimal-bw', 'modern', 'ink', 'panel', { headWeight: 400 }),
  T('cinematic', 'subtitle', 'film', 'fade', { align: 'center' }),
  T('elegant-premium', 'luxe', 'navygold', 'framed', { position: 'center', align: 'center' }),
  T('personal-diary', 'diary', 'ink', 'note', { position: 'top' }),
  T('vintage-film', 'retro', 'film', 'fade'),
  T('bold-storytelling', 'friendly', 'magenta', 'bands', { position: 'top' }),
  T('signature-sunrise', 'signature', 'sunrise', 'clean'),
  T('fresh-pool', 'fresh', 'pool', 'card'),
];
export const STARTER_IDS = STARTERS.map((s) => s.id) as [string, ...string[]];
export const starter = (id: string | null | undefined) => STARTERS.find((t) => t.id === id);
/** "Build a new look" starts from this one. */
export const BLANK_STARTER = 'minimal-editorial';

/** What a look is used for (prd.md 4.3), stored as ids. */
export const LOOK_CATEGORIES = ['all', 'story', 'humour', 'sports', 'travel', 'family', 'education', 'brands'] as const;
export type LookCategory = (typeof LOOK_CATEGORIES)[number];
/** Labels the prototype stored before categories were ids. */
const LEGACY_CATEGORIES = ['All content', 'Motivational and storytelling', 'Humour', 'Sports', 'Travel', 'Family', 'Educational', 'Brand partnerships'];
export function categoryId(v: unknown): LookCategory {
  if ((LOOK_CATEGORIES as readonly unknown[]).includes(v)) return v as LookCategory;
  const i = LEGACY_CATEGORIES.indexOf(String(v));
  return i >= 0 ? LOOK_CATEGORIES[i]! : 'all';
}

export const PAIRING_IDS = PAIRINGS.map((x) => x.id) as [string, ...string[]];
export const PALETTE_IDS = PALETTES.map((x) => x.id) as [string, ...string[]];
export const TREATMENT_IDS = TREATMENTS.map((x) => x.id) as [string, ...string[]];

/** Reads stored parts leniently: unknown ids become null. */
export function parseParts(v: unknown): LookParts {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const id = (x: unknown, list: readonly string[]) => (typeof x === 'string' && list.includes(x) ? x : null);
  return { pairing: id(o.pairing, PAIRING_IDS), palette: id(o.palette, PALETTE_IDS), treatment: id(o.treatment, TREATMENT_IDS) };
}

/** Shuffle (Look builder): a random pairing, palette and text style for the parts that are not locked; the layout
   (position, alignment, margins, gap, legibility) is kept. `rnd` returns [0, 1). */
export function shuffleLook(style: LookStyle, parts: LookParts, locks: { fonts: boolean; colours: boolean; style: boolean }, pairings: readonly Pairing[], rnd: () => number = Math.random): { style: LookStyle; parts: LookParts } {
  const pick = <T extends { id: string }>(arr: readonly T[], cur: string | null): T | undefined => {
    const o = arr.filter((x) => x.id !== cur);
    return o.length ? o[Math.floor(rnd() * o.length) % o.length] : undefined;
  };
  const next: LookStyle = { ...style };
  const p: LookParts = { ...parts };
  const keep = { position: style.position, align: style.align, margin: style.margin, gap: style.gap, legibility: style.legibility };
  if (!locks.fonts) { const x = pick(pairings, parts.pairing); if (x) { Object.assign(next, x.style); p.pairing = x.id; } }
  if (!locks.colours) { const x = pick(PALETTES, parts.palette); if (x) { Object.assign(next, x.style); p.palette = x.id; } }
  if (!locks.style) { const x = pick(TREATMENTS, parts.treatment); if (x) { Object.assign(next, x.style); p.treatment = x.id; } }
  return { style: { ...next, ...keep }, parts: p };
}

/** Applies a pairing, palette or text style to a look. */
export function applyPart(style: LookStyle, parts: LookParts, kind: keyof LookParts, id: string): { style: LookStyle; parts: LookParts } {
  const src = kind === 'pairing' ? pairing(id) : kind === 'palette' ? palette(id) : treatment(id);
  if (!src) return { style, parts };
  return { style: { ...style, ...src.style } as LookStyle, parts: { ...parts, [kind]: id } };
}

/** Which part a hand-tuned style key detaches from (the look no longer matches that pairing, palette or style). */
export function detachedPart(k: keyof LookStyle): keyof LookParts | null {
  if (['textBg', 'highlightStyle', 'border', 'shadow', 'radius', 'padding', 'bgOpacity'].includes(k)) return 'treatment';
  if (['colorText', 'colorSecondary', 'colorAccent', 'bgColor', 'highlightColor', 'highlightTextColor'].includes(k)) return 'palette';
  if (['fontPrimary', 'fontSecondary', 'headWeight', 'bodyWeight'].includes(k)) return 'pairing';
  return null;
}
