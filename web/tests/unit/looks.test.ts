/* Looks data and validators: the font library, building blocks and starter looks are consistent and named in both
   languages; stored styles are read leniently and written strictly. */
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { DICTIONARIES } from '@/i18n';
import {
  FONTS, LOOK_CATEGORIES, PAIRINGS, PALETTES, STARTERS, TREATMENTS, applyPart, categoryId, compose, detachedPart, fontByValue, fontName, fontValue,
  parseParts, shuffleLook,
} from '@/lib/looks';
import { LookStyleSchema, parseStyle } from '@/lib/looks/schema';
import { DEFAULT_STYLE, RANGES } from '@/lib/looks/style';
import { LookCreate, LookSave } from '@/server/validation/look';

describe('font library', () => {
  it('has unique names and values, and bundles Fraunces, Inter and Plus Jakarta Sans', () => {
    expect(new Set(FONTS.map((f) => f.name)).size).toBe(FONTS.length);
    expect(new Set(FONTS.map((f) => f.value)).size).toBe(FONTS.length);
    expect(FONTS.filter((f) => f.bundled).map((f) => f.name).sort()).toEqual(['Fraunces', 'Inter', 'Plus Jakarta Sans']);
  });
  it('leaves out fonts that cannot draw Romanian ș ț ă on macOS', () => {
    for (const n of ['Didot', 'Copperplate', 'Gill Sans', 'Optima', 'Herculanum', 'Arial Rounded MT Bold', 'Chalkduster']) expect(FONTS.some((f) => f.name === n), n).toBe(false);
  });
  it('falls back to a bundled font for every device font', () => {
    for (const f of FONTS.filter((x) => !x.bundled && x.cat !== 'mono')) expect(f.value, f.name).toMatch(/"(Fraunces|Inter|Plus Jakarta Sans)"/);
  });
  it('finds fonts by value and names values from outside the library', () => {
    expect(fontByValue(fontValue('Inter'))?.name).toBe('Inter');
    expect(fontName('"Somefont", serif')).toBe('Somefont');
    expect(() => fontValue('Comic Sans')).toThrow();
  });
});

describe('building blocks and starters', () => {
  it('use only library fonts and produce valid styles', () => {
    for (const p of PAIRINGS) expect(LookStyleSchema.safeParse({ ...DEFAULT_STYLE, ...p.style }).success, p.id).toBe(true);
    for (const x of [...PALETTES, ...TREATMENTS]) expect(LookStyleSchema.safeParse({ ...DEFAULT_STYLE, ...x.style }).success, x.id).toBe(true);
    for (const t of STARTERS) expect(LookStyleSchema.parse(t.style), t.id).toEqual(t.style);
  });
  it('include the twelve PRD directions plus two', () => {
    expect(STARTERS.map((s) => s.id)).toEqual(['minimal-editorial', 'bold-typography', 'modern-lifestyle', 'magazine', 'sporty', 'playful', 'minimal-bw', 'cinematic',
      'elegant-premium', 'personal-diary', 'vintage-film', 'bold-storytelling', 'signature-sunrise', 'fresh-pool']);
  });
  it('are named in every language', () => {
    const keys = [
      ...PAIRINGS.map((x) => `pairing.${x.id}.name`), ...PALETTES.map((x) => `palette.${x.id}.name`),
      ...TREATMENTS.flatMap((x) => [`treatment.${x.id}.name`, `treatment.${x.id}.desc`]),
      ...STARTERS.flatMap((x) => [`template.${x.id}.name`, `template.${x.id}.desc`]),
      ...LOOK_CATEGORIES.map((c) => `lookcat.${c}`), ...['serif', 'display', 'sans', 'condensed', 'rounded', 'slab', 'mono', 'hand'].map((c) => `fontcat.${c}`),
    ];
    for (const lang of ['en', 'ro'] as const) expect(keys.filter((k) => !(k in DICTIONARIES[lang])), lang).toEqual([]);
  });
  it('compose: defaults, then pairing, palette, text style, then layout', () => {
    const s = compose('headline', 'neon', 'bands', { position: 'center' });
    expect(s.fontPrimary).toBe(fontValue('DIN Condensed'));
    expect(s.colorAccent).toBe('#c6ff3d');
    expect(s.textBg).toBe('band');
    expect(s.position).toBe('center');
    expect(s.margin).toBe(DEFAULT_STYLE.margin);
  });
  it('applyPart sets the part and its values; detachedPart names what hand-tuning breaks', () => {
    const r = applyPart(DEFAULT_STYLE, { pairing: null, palette: null, treatment: null }, 'palette', 'pool');
    expect(r.parts.palette).toBe('pool');
    expect(r.style.bgColor).toBe('#0b4f73');
    expect(applyPart(DEFAULT_STYLE, r.parts, 'palette', 'nope')).toEqual({ style: DEFAULT_STYLE, parts: r.parts });
    expect(detachedPart('bgColor')).toBe('palette');
    expect(detachedPart('radius')).toBe('treatment');
    expect(detachedPart('fontPrimary')).toBe('pairing');
    expect(detachedPart('headSize')).toBeNull();
  });
  it('shuffle changes only unlocked parts and keeps the layout', () => {
    const base = { ...STARTERS[0]!.style, position: 'top' as const, margin: 120 };
    const parts = { ...STARTERS[0]!.parts };
    let i = 0;
    const rnd = () => [0.1, 0.5, 0.9][i++ % 3]!;
    const r = shuffleLook(base, parts, { fonts: true, colours: false, style: false }, PAIRINGS, rnd);
    expect(r.parts.pairing).toBe(parts.pairing);
    expect(r.style.fontPrimary).toBe(base.fontPrimary);
    expect(r.parts.palette).not.toBe(parts.palette);
    expect(r.parts.treatment).not.toBe(parts.treatment);
    expect(r.style.position).toBe('top');
    expect(r.style.margin).toBe(120);
    expect(LookStyleSchema.safeParse(r.style).success).toBe(true);
    const locked = shuffleLook(base, parts, { fonts: true, colours: true, style: true }, PAIRINGS, rnd);
    expect(locked).toEqual({ style: base, parts });
  });
  it('maps legacy category labels to ids', () => {
    expect(categoryId('Humour')).toBe('humour');
    expect(categoryId('sports')).toBe('sports');
    expect(categoryId('whatever')).toBe('all');
  });
});

describe('reading stored looks', () => {
  it('keeps valid fields and replaces invalid ones with defaults', () => {
    const s = parseStyle({ ...DEFAULT_STYLE, colorText: '#ABCDEF', headSize: 9999, fontPrimary: '"Evil", serif', position: 'left', extra: 1 });
    expect(s.colorText).toBe('#abcdef');
    expect(s.headSize).toBe(DEFAULT_STYLE.headSize);
    expect(s.fontPrimary).toBe(DEFAULT_STYLE.fontPrimary);
    expect(s.position).toBe(DEFAULT_STYLE.position);
    expect('extra' in s).toBe(false);
    expect(parseStyle(null)).toEqual(DEFAULT_STYLE);
    expect(parseStyle([1, 2])).toEqual(DEFAULT_STYLE);
  });
  it('drops unknown part ids', () => {
    expect(parseParts({ pairing: 'modern', palette: 'nope', treatment: 3 })).toEqual({ pairing: 'modern', palette: null, treatment: null });
    expect(parseParts('x')).toEqual({ pairing: null, palette: null, treatment: null });
  });
});

describe('look validators', () => {
  const t = STARTERS[1]!;
  const ok = { name: '  Bianca Editorial  ', category: 'sports', templateId: t.id, parts: t.parts, style: t.style };
  it('accepts a starter copy and trims the name', () => {
    expect(LookCreate.parse(ok).name).toBe('Bianca Editorial');
    expect(LookCreate.parse({ name: 'X', parts: { pairing: null, palette: null, treatment: null }, style: DEFAULT_STYLE })).toMatchObject({ category: 'all', templateId: null });
  });
  it('rejects empty or long names, unknown categories, templates and part ids', () => {
    for (const bad of [{ name: '   ' }, { name: 'x'.repeat(81) }, { category: 'Humour' }, { templateId: 'mine' }, { parts: { ...t.parts, palette: 'mine' } }, { user_id: 'x' }]) {
      expect(() => LookCreate.parse({ ...ok, ...bad }), JSON.stringify(bad)).toThrow(ZodError);
    }
  });
  it('rejects styles with fonts outside the library, bad colours, out-of-range numbers or extra keys', () => {
    const bad: Record<string, unknown>[] = [
      { fontPrimary: 'url(javascript:alert(1))' }, { colorText: 'red' }, { colorText: '#fff' }, { bgColor: '#12345g' },
      { headSize: RANGES.headSize.max + 1 }, { bgOpacity: -0.1 }, { headWeight: 450 }, { headWeight: 1000 }, { margin: Number.NaN },
      { position: 'left' }, { textBg: 'video' }, { uppercase: 'yes' }, { onload: 'x' },
    ];
    for (const b of bad) expect(LookCreate.safeParse({ ...ok, style: { ...t.style, ...b } }).success, JSON.stringify(b)).toBe(false);
    const { gap: _gap, ...missing } = t.style;
    expect(LookCreate.safeParse({ ...ok, style: missing }).success).toBe(false);
  });
  it('save needs the version it started from', () => {
    expect(LookSave.safeParse({ ...ok, templateId: undefined, seenUpdatedAt: '2026-12-30T12:00:00Z' }).success).toBe(false); // templateId is not editable
    const { templateId: _t, ...rest } = ok;
    expect(LookSave.parse({ ...rest, seenUpdatedAt: '2026-12-30T12:00:00Z' }).category).toBe('sports');
    expect(LookSave.safeParse(rest).success).toBe(false);
  });
});
