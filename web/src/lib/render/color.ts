/* Colour helpers for the renderer and the Look builder: WCAG relative luminance and contrast. Pure. */

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const m = String(hex).replace('#', '');
  const full = m.length === 3 ? m.split('').map((x) => x + x).join('') : m;
  const n = /^[0-9a-fA-F]{6}$/.test(full) ? parseInt(full, 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (c: readonly number[]): string =>
  '#' + c.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

const channel = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

/** WCAG relative luminance of an sRGB colour, 0 (black) to 1 (white). */
export const luminance = ([r, g, b]: readonly number[]): number => 0.2126 * channel(r ?? 0) + 0.7152 * channel(g ?? 0) + 0.0722 * channel(b ?? 0);
export const luminanceHex = (hex: string) => luminance(hexToRgb(hex));

/** WCAG contrast ratio of two luminances, 1 to 21. */
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const contrastHex = (a: string, b: string) => contrast(luminanceHex(a), luminanceHex(b));

/** WCAG reading: 4.5 for body text, 3 for large text. */
export const contrastVerdict = (ratio: number): 'good' | 'large' | 'low' => (ratio >= 4.5 ? 'good' : ratio >= 3 ? 'large' : 'low');

export const rgba = (hex: string, a: number) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };

/** Linear mix of two colours: w = 0 keeps c, 1 gives t. */
export const mix = (c: readonly number[], t: readonly number[], w: number): Rgb => [0, 1, 2].map((i) => (c[i] ?? 0) + ((t[i] ?? 0) - (c[i] ?? 0)) * w) as Rgb;
