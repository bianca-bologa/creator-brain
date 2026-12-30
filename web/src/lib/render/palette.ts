/* "Colours from the preview photo" (Look builder): a palette from the photo's dominant and most vivid colours, with
   white hook text on a darkened background. Pure: takes RGBA pixels (a small downscaled copy of the photo). */
import type { LookStyle } from '@/lib/looks/style';
import { luminance, mix, rgbToHex, type Rgb } from './color';

export type PhotoPalette = Pick<LookStyle, 'colorText' | 'colorSecondary' | 'colorAccent' | 'bgColor' | 'highlightColor' | 'highlightTextColor'>;

export function paletteFromPixels(d: ArrayLike<number>): PhotoPalette {
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 2 < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const x = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    x.n++; x.r += r; x.g += g; x.b += b;
    buckets.set(key, x);
  }
  const cols: Rgb[] = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 8).map((x) => [x.r / x.n, x.g / x.n, x.b / x.n]);
  if (!cols.length) cols.push([17, 17, 17]);
  const sat = ([r, g, b]: Rgb) => (Math.max(r, g, b) - Math.min(r, g, b)) / (Math.max(r, g, b) || 1);
  const darkest = [...cols].sort((a, b) => luminance(a) - luminance(b))[0]!;
  const vivid = [...cols].sort((a, b) => sat(b) - sat(a));
  const v0 = vivid[0]!;
  const BLACK: Rgb = [0, 0, 0], WHITE: Rgb = [255, 255, 255];
  return {
    colorText: '#ffffff',
    colorSecondary: rgbToHex(mix(vivid[1] ?? darkest, WHITE, 0.85)),
    colorAccent: rgbToHex(v0),
    bgColor: rgbToHex(mix(darkest, BLACK, 0.35)),
    highlightColor: rgbToHex(mix(v0, WHITE, 0.2)),
    highlightTextColor: rgbToHex(mix(darkest, BLACK, 0.5)),
  };
}
