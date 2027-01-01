/* Step indicators and single-slide save settings, without a browser: which step is current / done / open / locked,
   the markup of the content and onboarding steppers (accent class + aria-current="step" on exactly one step, ticks on
   done steps, links only where a step can be opened), the replace validators, and the remembered export settings. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ObFrame } from '@/app/onboarding/ObFrame';
import { FlowSteps } from '@/components/studio/FlowSteps';
import { translator } from '@/i18n';
import { STEPS, stepStates } from '@/lib/content';
import { DEFAULT_PREFS, parsePrefs } from '@/lib/export/deliver';
import { ReplaceConfirm, ReplacePrepare, SlidePhoto } from '@/server/validation/content';

/* The header's switches need the app router; they are not under test here. */
vi.mock('@/components/LangSwitch', () => ({ LangSwitch: () => null }));
vi.mock('@/components/ThemeSwitch', () => ({ ThemeSwitch: () => null }));

const ID = '33333333-3333-4333-8333-333333333333';
const U = '11111111-1111-4111-8111-111111111111';
const post = (o: Partial<{ hasStory: boolean; hasAngle: boolean; generated: boolean; mediaCount: number }> = {}) =>
  ({ id: ID, hasStory: false, hasAngle: false, generated: false, mediaCount: 0, ...o });

describe('stepStates', () => {
  it('a new post: media is current, story and later are locked', () => {
    expect(stepStates(post(), 'media')).toEqual({ media: 'current', story: 'locked', angles: 'locked', content: 'locked', editor: 'locked', preview: 'locked', export: 'locked' });
  });
  it('photos and a story: done; angles open', () => {
    expect(stepStates(post({ mediaCount: 3, hasStory: true }), 'story')).toMatchObject({ media: 'done', story: 'current', angles: 'open', content: 'locked' });
  });
  it('a generated post in the editor: earlier steps done, preview and export open', () => {
    const st = stepStates(post({ mediaCount: 3, hasStory: true, hasAngle: true, generated: true }), 'editor');
    expect(st).toEqual({ media: 'done', story: 'done', angles: 'done', content: 'done', editor: 'current', preview: 'open', export: 'open' });
    expect(stepStates(post({ mediaCount: 3, hasStory: true, hasAngle: true, generated: true }), 'export')).toMatchObject({ editor: 'done', preview: 'done', export: 'current' });
  });
  it('going back to the photos of a generated post keeps later steps done; exactly one current', () => {
    const st = stepStates(post({ mediaCount: 3, hasStory: true, hasAngle: true, generated: true }), 'media');
    expect(st).toMatchObject({ media: 'current', story: 'done', content: 'done', editor: 'open' });
    for (const s of STEPS) expect(Object.values(stepStates(post({ mediaCount: 1 }), s)).filter((x) => x === 'current')).toHaveLength(1);
  });
});

describe('FlowSteps markup', () => {
  const L = translator('en');
  const html = renderToStaticMarkup(createElement(FlowSteps, { L, post: post({ mediaCount: 3, hasStory: true, hasAngle: true, generated: true }), current: 'preview' }));
  it('marks exactly one step current with aria-current="step" and the accent class, not as a link', () => {
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(/<li class="current" aria-current="step"><span><b aria-hidden="true">6<\/b>Preview/);
    expect(html).not.toContain(`href="/studio/${ID}/preview"`);
  });
  it('done steps have a tick, a spoken "done" and a link; open steps a link; the list has a label', () => {
    expect(html).toMatch(new RegExp(`<li class="done"><a href="/studio/${ID}/media"><b aria-hidden="true">✓</b>Media<span class="sr-only"> \\(done\\)</span>`));
    expect(html).toMatch(new RegExp(`<li class="open"><a href="/studio/${ID}/export">`));
    expect(html).toContain('<ol class="flow-steps" aria-label="Content steps">');
    expect(html).not.toContain('style=');
  });
  it('Romanian labels, no diacritics', () => {
    const ro = renderToStaticMarkup(createElement(FlowSteps, { L: translator('ro'), post: post({ mediaCount: 1 }), current: 'story' }));
    expect(ro).toContain('(pasul curent)');
    expect(ro).not.toMatch(/[ăâîșțşţ]/i);
  });
});

describe('onboarding steps markup', () => {
  it('step 3: one current step with the accent class, ticks on steps 1-2, labels kept for screen readers', () => {
    const props: Parameters<typeof ObFrame>[0] = { locale: 'en', theme: 'system', project: { id: ID, onboarding_step: 4, onboarded: false }, step: 3, hasApproved: false, children: null };
    const html = renderToStaticMarkup(createElement(ObFrame, props));
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(/<li class="on" aria-current="step"><span><b aria-hidden="true">3<\/b><span class="ob-label">Audience<\/span>/);
    expect(html.match(/<li class="done">/g)).toHaveLength(2);
    expect(html).toMatch(new RegExp(`<li class="done"><a href="/onboarding/${ID}/1"><b aria-hidden="true">✓</b>`));
    expect(html).toMatch(new RegExp(`<li class=""><a href="/onboarding/${ID}/4">`)); // reached: can be opened
    expect(html).not.toContain(`href="/onboarding/${ID}/5"`);
  });
});

describe('replace validators', () => {
  const file = { name: 'a.jpg', type: 'image/jpeg', size: 10, width: 1080, height: 1350, preview: true };
  it('accept photo targets of the two kinds', () => {
    expect(SlidePhoto.parse({ slideId: ID, mediaId: U })).toEqual({ slideId: ID, mediaId: U });
    expect(ReplacePrepare.parse({ target: { kind: 'media', mediaId: U }, file }).target).toEqual({ kind: 'media', mediaId: U });
    expect(ReplaceConfirm.parse({ target: { kind: 'slide', slideId: ID }, upload: { ...file, mediaId: U } }).upload.mediaId).toBe(U);
  });
  it('refuse videos, paths, unknown keys, bad ids and oversized files', () => {
    expect(() => ReplacePrepare.parse({ target: { kind: 'media', mediaId: U }, file: { ...file, type: 'video/mp4' } })).toThrow();
    expect(() => ReplacePrepare.parse({ target: { kind: 'media', mediaId: U, path: `${U}/x.jpg` }, file })).toThrow();
    expect(() => ReplacePrepare.parse({ target: { kind: 'path', path: 'x' }, file })).toThrow();
    expect(() => ReplacePrepare.parse({ target: { kind: 'media', mediaId: U.toUpperCase() + 'x' }, file })).toThrow();
    expect(() => ReplacePrepare.parse({ target: { kind: 'media', mediaId: U }, file: { ...file, size: 26 * 1024 * 1024 } })).toThrow();
    expect(() => ReplaceConfirm.parse({ target: { kind: 'media', mediaId: U }, upload: { ...file, mediaId: '../../x' } })).toThrow();
    expect(() => SlidePhoto.parse({ slideId: ID, mediaId: U, userId: U })).toThrow();
  });
});

describe('remembered export settings', () => {
  it('parses what the export screen stored; anything else gives JPEG 92 %', () => {
    expect(parsePrefs(JSON.stringify({ kind: 'png', quality: 80 }))).toEqual({ kind: 'png', quality: 80 });
    expect(parsePrefs(JSON.stringify({ kind: 'jpeg', quality: 12 }))).toEqual({ kind: 'jpeg', quality: 60 });
    expect(parsePrefs(JSON.stringify({ kind: 'gif', quality: 'x' }))).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({ kind: 'jpeg', quality: 92 });
  });
});
