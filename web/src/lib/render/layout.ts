/* Geometry of a slide: sizes scale with the canvas width (a look is designed at 1080 px), safe areas on tall formats,
   where the text block sits, and the "intelligent legibility" decision (prd.md 4.4). Pure. */
import type { LookStyle } from '@/lib/looks/style';
import { contrast, luminanceHex } from './color';
import type { Line } from './text';

export const BASE_WIDTH = 1080;

export type Metrics = {
  w: number; h: number;
  /** Scale from the 1080 px design width. */ k: number;
  safeTop: number; safeBottom: number;
  boxed: boolean; pad: number; margin: number; maxW: number;
  headFont: string; bodyFont: string;
  headSize: number; bodySize: number; headLH: number; bodyLH: number; bandGap: number; letterSpacing: number;
};

export const headFontSpec = (s: Pick<LookStyle, 'headStyle' | 'headWeight' | 'fontPrimary'>, px: number) => `${s.headStyle === 'italic' ? 'italic ' : ''}${s.headWeight} ${px}px ${s.fontPrimary}`;
export const bodyFontSpec = (s: Pick<LookStyle, 'bodyWeight' | 'fontSecondary'>, px: number) => `${s.bodyWeight} ${px}px ${s.fontSecondary}`;

export function metrics(w: number, h: number, s: LookStyle): Metrics {
  const k = w / BASE_WIDTH;
  /* Stories and reels: keep text clear of the app's own top bar and caption area. */
  const tall = h / w > 1.6;
  const boxed = s.textBg === 'box' || s.textBg === 'band';
  const pad = boxed ? s.padding * k : 0;
  const margin = s.margin * k;
  return {
    w, h, k,
    safeTop: tall ? 210 * k : 0, safeBottom: tall ? 320 * k : 0,
    boxed, pad, margin, maxW: Math.max(1, w - margin * 2 - pad * 2),
    headFont: headFontSpec(s, s.headSize * k), bodyFont: bodyFontSpec(s, s.bodySize * k),
    headSize: s.headSize * k, bodySize: s.bodySize * k,
    headLH: s.headSize * k * s.lineHeight, bodyLH: s.bodySize * k * 1.32,
    bandGap: s.textBg === 'band' ? pad * 0.9 : 0,
    letterSpacing: s.letterSpacing * k,
  };
}

export type Block = {
  y0: number; blockH: number; blockW: number; gap: number;
  /** Left edge of the box behind the whole block (textBg "box"). */ boxX: number;
  /** True when the text does not fit on the slide. */ tooLong: boolean;
};

/** Where the text block sits: the preset (top / middle / bottom), then the slide's fine shift (offsetY, percent of the
   height), kept on the slide. "Too long" is judged at the preset, so a shift never reports text as too long. */
export function placeBlock(m: Metrics, s: Pick<LookStyle, 'position' | 'align' | 'gap'> & { offsetY?: number }, head: Line[], body: Line[]): Block {
  const gap = head.length && body.length ? s.gap * m.k : 0;
  const blockH = head.length * (m.headLH + m.bandGap) + gap + body.length * (m.bodyLH + m.bandGap);
  const blockW = Math.max(0, ...head.map((l) => l.width), ...body.map((l) => l.width));
  let y0: number;
  if (s.position === 'top') y0 = m.margin + m.safeTop + m.pad;
  else if (s.position === 'center') y0 = (m.h - blockH) / 2;
  else y0 = m.h - m.margin - m.safeBottom - m.pad - blockH;
  const boxX = s.align === 'center' ? (m.w - blockW) / 2 - m.pad : s.align === 'right' ? m.w - m.margin - blockW - 2 * m.pad : m.margin;
  const tooLong = y0 < (s.position === 'top' ? 0 : m.margin * 0.3) || y0 + blockH > m.h;
  const off = Number.isFinite(s.offsetY) ? (s.offsetY as number) : 0;
  if (off && !tooLong) y0 = Math.min(m.h - blockH - m.pad, Math.max(m.pad, y0 + (off / 100) * m.h));
  return { y0, blockH, blockW, gap, boxX, tooLong };
}

/** x of a line of width lw. */
export const lineX = (m: Metrics, align: LookStyle['align'], lw: number) =>
  align === 'center' ? (m.w - lw) / 2 : align === 'right' ? m.w - m.margin - m.pad - lw : m.margin + m.pad;

export type RegionStats = { mean: number; std: number };

/** Mean and standard deviation of luminance over RGBA pixels, sampling every `stride`-th pixel. */
export function regionStatsFromPixels(d: ArrayLike<number>, stride = 9): RegionStats {
  let sum = 0, sq = 0, n = 0;
  const ch = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  for (let i = 0; i + 2 < d.length; i += 4 * stride) {
    const l = 0.2126 * ch(d[i]!) + 0.7152 * ch(d[i + 1]!) + 0.0722 * ch(d[i + 2]!);
    sum += l; sq += l * l; n++;
  }
  if (!n) return { mean: 0, std: 0 };
  const mean = sum / n;
  return { mean, std: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
}

export type Fade = { dark: boolean; strength: number; ratio: number };

/** Whether the legibility check runs at all: it is on, there is text, and no near-opaque box already backs it. */
export const legibilityApplies = (s: Pick<LookStyle, 'legibility' | 'bgOpacity'>, boxed: boolean, hasText: boolean) =>
  s.legibility && hasText && !(boxed && s.bgOpacity >= 0.6);

/**
 * The approved contrast treatment: when the photo behind the text gives a contrast under 3.2:1, or the area is busy
 * (std > 0.2) and under 6:1, a soft fade (dark behind light text, light behind dark text) is added. The look itself
 * is not changed. Returns null when the text is readable as it is.
 */
export function legibilityFade(stats: RegionStats, textHex: string): Fade | null {
  const tl = luminanceHex(textHex);
  const ratio = contrast(stats.mean, tl);
  const busy = stats.std > 0.2;
  if (!(ratio < 3.2 || (busy && ratio < 6))) return null;
  const strength = Math.min(0.72, 0.38 + (3.2 - Math.min(ratio, 3.2)) * 0.12 + (busy ? 0.1 : 0));
  return { dark: tl > 0.4, strength, ratio };
}
