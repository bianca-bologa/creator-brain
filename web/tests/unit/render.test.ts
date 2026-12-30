/* The pure parts of the post renderer: words and highlights, line breaking (including punctuation glued to a
   highlight), colour and contrast, layout, the legibility decision, and palettes from pixels. */
import { describe, expect, it } from 'vitest';
import { translator } from '@/i18n';
import { DEFAULT_STYLE, type LookStyle } from '@/lib/looks/style';
import { contrast, contrastHex, contrastVerdict, hexToRgb, luminanceHex, mix, rgbToHex, rgba } from '@/lib/render/color';
import { headFontSpec, legibilityApplies, legibilityFade, lineX, metrics, placeBlock, regionStatsFromPixels } from '@/lib/render/layout';
import { renderNoteText } from '@/lib/render/notes';
import { paletteFromPixels } from '@/lib/render/palette';
import { splitWords, wordPositions, wrapText } from '@/lib/render/text';

/* A fake monospace measure: 10 px per character. */
const mono = (s: string) => s.length * 10;
const text = (lines: ReturnType<typeof wrapText>) => lines.map((l) => l.words.map((w, i) => (i && !w.glue ? ' ' : '') + w.w).join(''));

describe('splitWords', () => {
  it('splits on whitespace and marks *highlighted* words', () => {
    expect(splitWords('6 AM. *Still showed* up.')).toEqual([
      { w: '6', hl: false, glue: false }, { w: 'AM.', hl: false, glue: false },
      { w: 'Still', hl: true, glue: false }, { w: 'showed', hl: true, glue: false }, { w: 'up.', hl: false, glue: false },
    ]);
  });
  it('glues punctuation that touches a highlight to it', () => {
    expect(splitWords('a *chef*.')).toEqual([{ w: 'a', hl: false, glue: false }, { w: 'chef', hl: true, glue: false }, { w: '.', hl: false, glue: true }]);
    expect(splitWords('(*da*)')).toEqual([{ w: '(', hl: false, glue: false }, { w: 'da', hl: true, glue: true }, { w: ')', hl: false, glue: true }]);
  });
  it('keeps Romanian letters and ignores empty input', () => {
    expect(splitWords('ȘȚșțĂăÂâÎî *ăș*').map((w) => w.w)).toEqual(['ȘȚșțĂăÂâÎî', 'ăș']);
    expect(splitWords('')).toEqual([]);
    expect(splitWords('  *  * ')).toEqual([]);
  });
});

describe('wrapText', () => {
  it('breaks lines at the width and starts a paragraph on each newline', () => {
    expect(text(wrapText('aaa bbb ccc', 70, mono))).toEqual(['aaa bbb', 'ccc']);
    expect(text(wrapText('aaa\nbbb', 1000, mono))).toEqual(['aaa', 'bbb']);
    expect(wrapText('aaa bbb', 1000, mono)[0]?.width).toBe(70);
  });
  it('never leaves punctuation after a highlight alone on the next line', () => {
    /* "abc *chef*." with room for "abc chef" (80) but not "abc chef." (90): the word moves together with its ".". */
    const lines = wrapText('abc *chef*.', 85, mono);
    expect(text(lines)).toEqual(['abc', 'chef.']);
    expect(lines[1]?.words.map((w) => [w.w, w.hl, w.glue])).toEqual([['chef', true, false], ['.', false, true]]);
    expect(lines[1]?.width).toBe(50);
  });
  it('counts glued pieces without a space', () => {
    const [line] = wrapText('*da*!', 1000, mono);
    expect(line?.width).toBe(30);
    expect(wordPositions(line!, 100, 10)).toEqual([100, 120]);
  });
  it('gives a word wider than the line its own line', () => {
    expect(text(wrapText('a supercalifragilistic b', 50, mono))).toEqual(['a', 'supercalifragilistic', 'b']);
  });
  it('positions words with one space between them', () => {
    const [line] = wrapText('ab cd', 1000, mono);
    expect(wordPositions(line!, 0, 10)).toEqual([0, 30]);
  });
});

describe('colour helpers', () => {
  it('parses hex (3 and 6 digits) and writes it back', () => {
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
    expect(hexToRgb('#0b4f73')).toEqual([11, 79, 115]);
    expect(hexToRgb('nonsense')).toEqual([0, 0, 0]);
    expect(rgbToHex([11, 79, 115])).toBe('#0b4f73');
    expect(rgbToHex([300, -4, 127.6])).toBe('#ff0080');
    expect(rgba('#ff0000', 0.5)).toBe('rgba(255,0,0,0.5)');
    expect(mix([0, 0, 0], [255, 255, 255], 0.5)).toEqual([127.5, 127.5, 127.5]);
  });
  it('computes WCAG luminance and contrast', () => {
    expect(luminanceHex('#ffffff')).toBeCloseTo(1, 5);
    expect(luminanceHex('#000000')).toBe(0);
    expect(contrastHex('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast(0.5, 0.5)).toBe(1);
    expect(contrastHex('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
  it('reads contrast like WCAG (4.5 body, 3 large)', () => {
    expect(contrastVerdict(4.5)).toBe('good');
    expect(contrastVerdict(3.2)).toBe('large');
    expect(contrastVerdict(2.9)).toBe('low');
  });
});

describe('layout', () => {
  const s = (o: Partial<LookStyle> = {}): LookStyle => ({ ...DEFAULT_STYLE, ...o });
  it('scales everything from the 1080 px design width', () => {
    const m = metrics(540, 675, s());
    expect(m.k).toBe(0.5);
    expect(m.margin).toBe(42);
    expect(m.headSize).toBe(42);
    expect(m.maxW).toBe(540 - 84);
    expect(m.headFont).toBe(`500 42px ${DEFAULT_STYLE.fontPrimary}`);
    expect(headFontSpec({ ...s(), headStyle: 'italic', headWeight: 400 }, 40)).toBe(`italic 400 40px ${DEFAULT_STYLE.fontPrimary}`);
  });
  it('adds padding only for boxed text and safe areas only on tall formats', () => {
    expect(metrics(1080, 1350, s({ textBg: 'box', padding: 30 })).pad).toBe(30);
    expect(metrics(1080, 1350, s({ textBg: 'gradient', padding: 30 })).pad).toBe(0);
    expect(metrics(1080, 1350, s()).safeBottom).toBe(0);
    expect(metrics(1080, 1920, s()).safeBottom).toBe(320);
  });
  it('places the block at the top, centre or bottom and aligns lines', () => {
    const lines = wrapText('aaa bbb', 1000, mono);
    const at = (position: LookStyle['position']) => { const st = s({ position }); return placeBlock(metrics(1080, 1350, st), st, lines, []); };
    const h = DEFAULT_STYLE.headSize * DEFAULT_STYLE.lineHeight;
    expect(at('top').y0).toBe(84);
    expect(at('center').y0).toBeCloseTo((1350 - h) / 2, 5);
    expect(at('bottom').y0).toBeCloseTo(1350 - 84 - h, 5);
    const m = metrics(1080, 1350, s());
    expect(lineX(m, 'left', 70)).toBe(84);
    expect(lineX(m, 'center', 70)).toBe(505);
    expect(lineX(m, 'right', 70)).toBe(1080 - 84 - 70);
  });
  it('adds the hook-to-body gap only when both exist, and flags text that does not fit', () => {
    const st = s();
    const m = metrics(1080, 1350, st);
    const one = wrapText('a', 1000, mono);
    expect(placeBlock(m, st, one, one).gap).toBe(22);
    expect(placeBlock(m, st, one, []).gap).toBe(0);
    const many = wrapText(Array.from({ length: 30 }, () => 'x').join('\n'), 1000, mono);
    expect(placeBlock(m, st, many, []).tooLong).toBe(true);
    expect(placeBlock(m, st, one, []).tooLong).toBe(false);
  });
});

describe('legibility', () => {
  it('measures mean and spread of luminance', () => {
    const white = new Uint8ClampedArray(4 * 100).fill(255);
    expect(regionStatsFromPixels(white, 1)).toEqual({ mean: 1, std: 0 });
    const half = new Uint8ClampedArray(4 * 100);
    for (let i = 0; i < 100; i++) half.fill(i % 2 ? 255 : 0, i * 4, i * 4 + 4);
    const st = regionStatsFromPixels(half, 1);
    expect(st.mean).toBeCloseTo(0.5, 5);
    expect(st.std).toBeCloseTo(0.5, 5);
    expect(regionStatsFromPixels(new Uint8ClampedArray(0))).toEqual({ mean: 0, std: 0 });
  });
  it('adds a dark fade behind white text on a bright photo, none on a dark calm one', () => {
    const f = legibilityFade({ mean: 0.9, std: 0.05 }, '#ffffff');
    expect(f?.dark).toBe(true);
    expect(f!.ratio).toBeLessThan(3.2);
    expect(f!.strength).toBeGreaterThan(0.38);
    expect(f!.strength).toBeLessThanOrEqual(0.72);
    expect(legibilityFade({ mean: 0.02, std: 0.05 }, '#ffffff')).toBeNull();
  });
  it('adds a light fade behind dark text, and treats busy areas more strictly', () => {
    expect(legibilityFade({ mean: 0.05, std: 0.05 }, '#111111')?.dark).toBe(false);
    /* contrast about 4.3: fine when calm, faded when busy */
    expect(legibilityFade({ mean: 0.17, std: 0.1 }, '#ffffff')).toBeNull();
    expect(legibilityFade({ mean: 0.17, std: 0.3 }, '#ffffff')).not.toBeNull();
  });
  it('is skipped when off, without text, or behind a near-opaque box', () => {
    expect(legibilityApplies({ legibility: true, bgOpacity: 0.5 }, true, true)).toBe(true);
    expect(legibilityApplies({ legibility: true, bgOpacity: 0.6 }, true, true)).toBe(false);
    expect(legibilityApplies({ legibility: true, bgOpacity: 0.9 }, false, true)).toBe(true);
    expect(legibilityApplies({ legibility: false, bgOpacity: 0 }, false, true)).toBe(false);
    expect(legibilityApplies({ legibility: true, bgOpacity: 0 }, false, false)).toBe(false);
  });
  it('words the notes in the app language', () => {
    expect(renderNoteText(translator('en'), 'en', { kind: 'fade', dark: true, ratio: 2.345 })).toContain('(contrast was 2.3:1)');
    expect(renderNoteText(translator('ro'), 'ro', { kind: 'fade', dark: false, ratio: 2.345 })).toContain('2,3:1');
    expect(renderNoteText(translator('en'), 'en', { kind: 'tooLong' })).toMatch(/longer than fits/);
  });
});

describe('paletteFromPixels', () => {
  it('takes the vivid colour as accent and a darkened background', () => {
    const px = new Uint8ClampedArray(4 * 10);
    for (let i = 0; i < 10; i++) px.set(i < 7 ? [20, 30, 40, 255] : [230, 40, 60, 255], i * 4);
    const p = paletteFromPixels(px);
    expect(p.colorText).toBe('#ffffff');
    expect(p.colorAccent).toBe('#e6283c');
    expect(p.bgColor).toBe(rgbToHex([13, 19.5, 26]));
    for (const v of Object.values(p)) expect(v).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('copes with an empty image', () => {
    expect(paletteFromPixels(new Uint8ClampedArray(0)).colorText).toBe('#ffffff');
  });
});
