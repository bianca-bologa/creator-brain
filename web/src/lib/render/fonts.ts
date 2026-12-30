/* Web-font loading before drawing. Canvas text does not trigger web-font downloads the way HTML does, and the
   Romanian letters ă ș ț live in the separate latin-ext files (unicode-range). So both subsets of a look's fonts are
   loaded with document.fonts.load and a sample that covers them before the first paint and before an export;
   otherwise those letters would be drawn in a fallback font. Browser-only; safe to import on the server. */
import type { LookStyle } from '@/lib/looks/style';
import { bodyFontSpec, headFontSpec } from './layout';

/** Letters from both subsets: latin (A a â î) and latin-ext (Ș Ț ș ț Ă ă). */
export const FONT_SAMPLE = 'AaBb ȘȚșțĂăÂâÎî';
const TIMEOUT_MS = 2500;
const cache = new Map<string, Promise<unknown>>();

export function loadFont(spec: string): Promise<unknown> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  let p = cache.get(spec);
  if (!p) {
    p = Promise.race([document.fonts.load(spec, FONT_SAMPLE).catch(() => null), new Promise((r) => setTimeout(r, TIMEOUT_MS))]);
    cache.set(spec, p);
  }
  return p;
}

/** Resolves when the hook and body fonts of a style are ready (or after a timeout, so drawing never hangs). */
export async function fontsReady(...styles: Pick<LookStyle, 'headStyle' | 'headWeight' | 'fontPrimary' | 'bodyWeight' | 'fontSecondary'>[]): Promise<void> {
  await Promise.all(styles.flatMap((s) => [loadFont(headFontSpec(s, 40)), loadFont(bodyFontSpec(s, 40))]));
}
