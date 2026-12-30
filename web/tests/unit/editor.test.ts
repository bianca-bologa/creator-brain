/* The editor's rules: what a slide is drawn with (look + its own changes), setting and dropping overrides, "apply to
   all", lenient reading, undo history, and the fine vertical shift in the renderer's layout. */
import { describe, expect, it } from 'vitest';
import {
  HISTORY_LIMIT, OFFSET_RANGE, applyToAll, changedSlides, cleanOverrides, countOverrides, effectiveStyle, emptyHistory, record, redo, setOverride, undo,
  type SlideSnapshot,
} from '@/lib/editor';
import { STARTERS } from '@/lib/looks/blocks';
import { DEFAULT_STYLE, fontValue } from '@/lib/looks';
import { metrics, placeBlock, type Line } from '@/lib/render';
import { parseSlideStyle, SlideStyle, GeneratedEdit } from '@/server/validation/content';

const look = STARTERS.find((s) => s.id === 'bold-typography')!.style;
const line = (width: number): Line => ({ words: [{ w: 'x', hl: false, glue: false, width }], width });

describe('effective style', () => {
  it('is defaults, then the look, then the slide; offsetY defaults to 0', () => {
    const s = effectiveStyle(look, { colorText: '#ff0000', offsetY: 5 });
    expect(s.colorText).toBe('#ff0000');
    expect(s.position).toBe(look.position);
    expect(s.offsetY).toBe(5);
    expect(effectiveStyle({}, null)).toEqual({ ...DEFAULT_STYLE, offsetY: 0 });
  });

  it('a slide keeps its own changes when the look is switched; everything else follows the new look', () => {
    const other = STARTERS.find((s) => s.id === 'minimal-editorial')!.style;
    const o = { headSize: 120 };
    expect(effectiveStyle(other, o).headSize).toBe(120);
    expect(effectiveStyle(other, o).fontPrimary).toBe(other.fontPrimary);
    expect(effectiveStyle(look, o).fontPrimary).toBe(look.fontPrimary);
  });
});

describe('setOverride', () => {
  it('stores a change and drops it again when set back to the look value', () => {
    let o = setOverride({}, look, 'headSize', 100);
    expect(o).toEqual({ headSize: 100 });
    o = setOverride(o, look, 'align', 'right');
    expect(countOverrides(o)).toBe(2);
    o = setOverride(o, look, 'headSize', look.headSize);
    expect(o).toEqual({ align: 'right' });
    expect(setOverride({}, look, 'offsetY', 0)).toEqual({});
    expect(setOverride({}, look, 'offsetY', -12)).toEqual({ offsetY: -12 });
  });

  it('never mutates its input', () => {
    const o = Object.freeze({ headSize: 100 });
    expect(() => setOverride(o, look, 'headSize', 90)).not.toThrow();
    expect(o).toEqual({ headSize: 100 });
  });
});

describe('apply to all', () => {
  const slides = [
    { id: 'a', heading: 'Unu', style: { colorText: '#ff0000', headSize: 110 } },
    { id: 'b', heading: 'Doi', style: { align: 'right' as const, headSize: 60 } },
    { id: 'c', heading: 'Trei', style: {} },
  ];
  it('copies the source slide changes to every slide, keeps other keys and never touches texts', () => {
    const out = applyToAll(slides, 'a');
    expect(out.map((s) => s.style)).toEqual([
      { colorText: '#ff0000', headSize: 110 },
      { align: 'right', headSize: 110, colorText: '#ff0000' },
      { colorText: '#ff0000', headSize: 110 },
    ]);
    expect(out.map((s) => s.heading)).toEqual(['Unu', 'Doi', 'Trei']);
    expect(slides[1]!.style).toEqual({ align: 'right', headSize: 60 }); // input untouched
  });
  it('an unknown source changes nothing', () => {
    expect(applyToAll(slides, 'zzz')).toEqual(slides);
  });
});

describe('reading stored overrides', () => {
  it('keeps valid keys, clamps numbers and drops the rest (browser reader)', () => {
    expect(cleanOverrides({ headSize: 999, offsetY: -80, colorText: '#ABCDEF', align: 'diagonal', evil: 1, uppercase: 'yes', headWeight: 650, fontPrimary: fontValue('Inter') }))
      .toEqual({ headSize: 160, offsetY: OFFSET_RANGE.min, colorText: '#abcdef', fontPrimary: fontValue('Inter') });
    expect(cleanOverrides(null)).toEqual({});
    expect(cleanOverrides([1, 2])).toEqual({});
  });
  it('the server reader keeps only values the strict schema accepts', () => {
    expect(parseSlideStyle({ headSize: 999, align: 'center', colorText: '#ABCDEF', offsetY: 12, fontPrimary: '"Comic Sans MS", cursive', x: 1 }))
      .toEqual({ align: 'center', colorText: '#abcdef', offsetY: 12 });
  });
});

describe('slide style validation (writes)', () => {
  it('accepts any subset of a look style plus offsetY', () => {
    expect(SlideStyle.parse({})).toEqual({});
    expect(SlideStyle.parse({ headSize: 90, textBg: 'box', bgOpacity: 0.4, offsetY: -40, fontPrimary: fontValue('Fraunces') })).toMatchObject({ headSize: 90, offsetY: -40 });
  });
  it('refuses unknown keys, out-of-range numbers, bad colours, fonts outside the library and bad weights', () => {
    for (const bad of [{ evil: true }, { headSize: 10 }, { offsetY: 41 }, { colorText: 'red' }, { colorText: '#12345' }, { fontPrimary: 'url(x)' }, { headWeight: 450 }, { position: 'left' }, { offsetY: Number.NaN }]) {
      expect(SlideStyle.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
  it('the editor edits are part of GeneratedEdit', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(GeneratedEdit.parse({ kind: 'slideStyle', id, style: { align: 'center' } })).toEqual({ kind: 'slideStyle', id, style: { align: 'center' } });
    expect(GeneratedEdit.parse({ kind: 'styleToAll', id })).toEqual({ kind: 'styleToAll', id });
    expect(GeneratedEdit.safeParse({ kind: 'slideStyle', id, style: { user_id: 'x' } }).success).toBe(false);
    expect(GeneratedEdit.safeParse({ kind: 'styleToAll', id: 'nope' }).success).toBe(false);
  });
});

describe('undo history', () => {
  const s = (h: string, style = {}): SlideSnapshot[] => [{ id: 'a', heading: h, body: '', style }];
  it('records, undoes and redoes; a new edit clears the redo stack', () => {
    let h = record(emptyHistory(), s('1'), 1000);
    h = record(h, s('2'), 5000);
    const u = undo(h, s('3'))!;
    expect(u.state).toEqual(s('2'));
    const r = redo(u.history, u.state)!;
    expect(r.state).toEqual(s('3'));
    const u2 = undo(r.history, r.state)!;
    const after = record(u2.history, u2.state, 9000);
    expect(after.future).toEqual([]);
    expect(undo(emptyHistory(), s('x'))).toBeNull();
    expect(redo(emptyHistory(), s('x'))).toBeNull();
  });
  it('merges quick successive edits (typing, sliders) into one step and keeps at most the limit', () => {
    let h = record(emptyHistory(), s('a'), 1000);
    h = record(h, s('ab'), 1300);
    h = record(h, s('abc'), 1600);
    expect(h.past).toEqual([s('a')]);
    for (let k = 0; k < HISTORY_LIMIT + 10; k++) h = record(h, s(String(k)), 10_000 + k * 1000);
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });
  it('tells which slides changed in text and in style', () => {
    const a: SlideSnapshot[] = [{ id: 'a', heading: 'x', body: '', style: {} }, { id: 'b', heading: 'y', body: '', style: { headSize: 90 } }];
    const b: SlideSnapshot[] = [{ id: 'a', heading: 'x!', body: '', style: {} }, { id: 'b', heading: 'y', body: '', style: {} }];
    expect(changedSlides(a, b)).toEqual([{ id: 'a', text: true, style: false }, { id: 'b', text: false, style: true }]);
  });
});

describe('fine vertical position in the layout', () => {
  const m = metrics(1080, 1350, { ...DEFAULT_STYLE });
  const head = [line(500), line(400)];
  it('shifts the block by a percentage of the height', () => {
    const base = placeBlock(m, { position: 'center', align: 'left', gap: 22 }, head, []);
    const down = placeBlock(m, { position: 'center', align: 'left', gap: 22, offsetY: 10 }, head, []);
    expect(down.y0 - base.y0).toBeCloseTo(135, 5);
  });
  it('keeps the block on the slide, and judges "too long" at the preset', () => {
    const top = placeBlock(m, { position: 'top', align: 'left', gap: 22, offsetY: -40 }, head, []);
    expect(top.y0).toBeGreaterThanOrEqual(0);
    const bottom = placeBlock(m, { position: 'bottom', align: 'left', gap: 22, offsetY: 40 }, head, []);
    expect(bottom.y0 + bottom.blockH).toBeLessThanOrEqual(1350);
    expect(bottom.tooLong).toBe(false);
  });
});
