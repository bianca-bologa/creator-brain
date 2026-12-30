/* Content Studio rules that need no database: upload checks, storage path rules, steps, titles, and the validators
   every server action and /api/v1 handler uses. */
import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES, MAX_MEDIA, checkFiles, isOwnMediaPath, mediaChanged, mediaTypeOf, normaliseHashtags, originalPath, parseMediaPath, previewPath,
  reachableSteps, resumeHref, titleFromStory,
} from '@/lib/content';
import { ContentPatch, GeneratedEdit, MediaOrder, UploadBatch, UploadConfirm, GenerateRun, AnglesRun } from '@/server/validation/content';
import { t } from '@/i18n';

const U = '11111111-1111-4111-8111-111111111111';
const P = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const M = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const parts = { userId: U, projectId: P, contentId: C };

describe('what may be uploaded', () => {
  const f = (name: string, type: string, size = 1000) => ({ name, type, size });
  it('accepts photos and the supported videos, using the extension when the browser gives no type', () => {
    expect(mediaTypeOf(f('a.jpg', 'image/jpg'))).toBe('image/jpeg');
    expect(mediaTypeOf(f('a.JPG', ''))).toBe('image/jpeg');
    expect(mediaTypeOf(f('clip.mov', ''))).toBe('video/quicktime');
    expect(mediaTypeOf(f('a.heic', 'image/heic'))).toBeNull();
    expect(mediaTypeOf(f('a.svg', 'image/svg+xml'))).toBeNull(); // svg can carry script
    expect(mediaTypeOf(f('a.gif', ''))).toBeNull();
  });
  it('reports type, size, empty and count problems per file and keeps the good ones', () => {
    const files = [f('ok.jpg', 'image/jpeg'), f('big.png', 'image/png', MAX_FILE_BYTES + 1), f('empty.webp', 'image/webp', 0), f('x.pdf', 'application/pdf'), f('v.mp4', 'video/mp4')];
    const r = checkFiles(files, 0);
    expect(r.ok.map((x) => [x.name, x.mediaType])).toEqual([['ok.jpg', 'image/jpeg'], ['v.mp4', 'video/mp4']]);
    expect(r.problems.map((p) => [p.name, p.problem])).toEqual([['big.png', 'size'], ['empty.webp', 'empty'], ['x.pdf', 'type']]);
    expect(r.problems[0]!.mb).toBe(25);
    const full = checkFiles([f('a.jpg', 'image/jpeg'), f('b.jpg', 'image/jpeg')], MAX_MEDIA - 1);
    expect(full.ok).toHaveLength(1);
    expect(full.problems).toEqual([{ name: 'b.jpg', problem: 'max' }]);
  });
});

describe('storage paths', () => {
  it('are built from checked ids under the owner folder', () => {
    expect(originalPath({ ...parts, mediaId: M }, 'image/png')).toBe(`${U}/${P}/${C}/${M}.png`);
    expect(previewPath({ ...parts, mediaId: M })).toBe(`${U}/${P}/${C}/${M}.preview.jpg`);
    expect(parseMediaPath(`${U}/${P}/${C}/${M}.preview.jpg`)).toMatchObject({ mediaId: M, preview: true });
  });
  it('anything else is refused: other owners, posts, traversal, other shapes, upper case', () => {
    expect(isOwnMediaPath(`${U}/${P}/${C}/${M}.jpg`, parts)).toBe(true);
    expect(isOwnMediaPath(`${OTHER}/${P}/${C}/${M}.jpg`, parts)).toBe(false);
    expect(isOwnMediaPath(`${U}/${P}/${OTHER}/${M}.jpg`, parts)).toBe(false);
    for (const bad of [`${U}/${P}/${C}/../${M}.jpg`, `${U}/${P}/${C}/${M}.jpg/x`, `/${U}/${P}/${C}/${M}.jpg`, `${U}/${P}/${C}/${M}.exe`,
      `ABCDEF12-1111-4111-8111-111111111111/${P}/${C}/${M}.jpg`, `${U}/${P}/${C}/${M}.jpg `, `${U}/${P}/${C}/${M}.svg`, `${U}/${P}/${M}.jpg`]) {
      expect(parseMediaPath(bad), bad).toBeNull();
    }
  });
});

describe('steps and resuming', () => {
  const base = { id: C, hasStory: false, hasAngle: false, generated: false, mediaCount: 0 };
  it('"Continue" opens the furthest step reached', () => {
    expect(resumeHref(base)).toBe(`/studio/${C}/media`);
    expect(resumeHref({ ...base, mediaCount: 3 })).toBe(`/studio/${C}/story`);
    expect(resumeHref({ ...base, mediaCount: 3, hasStory: true })).toBe(`/studio/${C}/angles`);
    expect(resumeHref({ ...base, hasStory: true, hasAngle: true })).toBe(`/studio/${C}/content`);
    expect(resumeHref({ ...base, generated: true })).toBe(`/studio/${C}/editor`);
  });
  it('later steps open only when the earlier ones are done', () => {
    expect(reachableSteps(base)).toMatchObject({ media: true, story: false, angles: false, content: false, editor: false, preview: false, export: false });
    expect(reachableSteps({ ...base, mediaCount: 1, hasStory: true, hasAngle: true })).toMatchObject({ content: true, editor: false, preview: false, export: false });
    expect(reachableSteps({ ...base, mediaCount: 1, hasStory: true, generated: true })).toMatchObject({ story: true, angles: true, content: true, editor: true, preview: true, export: true });
  });
});

describe('small text rules', () => {
  it('working title from the first sentence, without "these photos were taken"', () => {
    expect(titleFromStory('These pictures were taken at 6 AM at the pool. Then more.')).toBe('at 6 AM at the pool');
    expect(titleFromStory('Pozele sunt de azi-dimineata, de la bazin. Restul.')).toBe('de azi-dimineata, de la bazin');
    expect(titleFromStory('A very long first sentence that keeps going and going well past the limit').length).toBeLessThanOrEqual(49);
  });
  it('photos changed after generating', () => {
    expect(mediaChanged([], [M])).toBe(false);
    expect(mediaChanged([M, OTHER], [M, OTHER])).toBe(false);
    expect(mediaChanged([M, OTHER], [OTHER, M])).toBe(true);
    expect(mediaChanged([M], [M, OTHER])).toBe(true);
  });
  it('hashtags as typed become clean tags', () => {
    expect(normaliseHashtags(' #inot ##dimineata, mamica  ')).toBe('#inot #dimineata #mamica');
    expect(normaliseHashtags('')).toBe('');
  });
  it('the Romanian dictionary has the Content Studio texts', () => {
    expect(t('ro', 'gen.ctaToLast')).toBe('Pune indemnul ales pe ultimul slide');
    expect(t('ro', 'studio.media', { n: 1 })).toBe('1 fisier media');
  });
});

describe('content validators', () => {
  it('patch: only known fields, story fields capped, look id must be a uuid', () => {
    expect(ContentPatch.parse({ title: '  Hi ', story: { story: 'x' } })).toEqual({ title: 'Hi', story: { story: 'x' } });
    expect(ContentPatch.safeParse({ status: 'exported' }).success).toBe(false);
    expect(ContentPatch.safeParse({ story: { story: 'x'.repeat(6001) } }).success).toBe(false);
    expect(ContentPatch.safeParse({ story: { secret: 'x' } }).success).toBe(false);
    expect(ContentPatch.safeParse({ lookId: '../x' }).success).toBe(false);
    expect(ContentPatch.safeParse({ format: 'ig-gif' }).success).toBe(false);
  });
  it('uploads: allowed types and sizes only, at most ten, no client paths', () => {
    const one = { name: 'a.jpg', type: 'image/jpeg', size: 10, width: 100, height: 120, preview: true };
    expect(UploadBatch.parse({ files: [one] }).files[0]).toEqual(one);
    expect(UploadBatch.safeParse({ files: [{ ...one, type: 'image/svg+xml' }] }).success).toBe(false);
    expect(UploadBatch.safeParse({ files: [{ ...one, size: MAX_FILE_BYTES + 1 }] }).success).toBe(false);
    expect(UploadBatch.safeParse({ files: Array.from({ length: MAX_MEDIA + 1 }, () => one) }).success).toBe(false);
    expect(UploadBatch.safeParse({ files: [] }).success).toBe(false);
    expect(UploadConfirm.safeParse({ ...one, mediaId: M, storagePath: 'x' }).success).toBe(false);
    expect(UploadConfirm.safeParse({ ...one, mediaId: 'nope' }).success).toBe(false);
  });
  it('order: unique ids', () => {
    expect(MediaOrder.safeParse({ ids: [M, OTHER] }).success).toBe(true);
    expect(MediaOrder.safeParse({ ids: [M, M] }).success).toBe(false);
  });
  it('angles and generate runs', () => {
    expect(AnglesRun.parse({})).toEqual({ force: false, retryAnalysis: false, skipAnalysis: false });
    expect(AnglesRun.safeParse({ admin: true }).success).toBe(false);
    expect(GenerateRun.parse({ angleId: 'story' })).toEqual({ angleId: 'story', lookId: null });
    expect(GenerateRun.safeParse({ angleId: '' }).success).toBe(false);
  });
  it('edits: hooks are one line and never empty; unknown kinds refused', () => {
    expect(GeneratedEdit.parse({ kind: 'hook', id: M, text: 'a\nb' })).toEqual({ kind: 'hook', id: M, text: 'a b' });
    expect(GeneratedEdit.safeParse({ kind: 'hook', id: M, text: '  ' }).success).toBe(false);
    expect(GeneratedEdit.safeParse({ kind: 'hook', id: M, text: 'x'.repeat(301) }).success).toBe(false);
    expect(GeneratedEdit.parse({ kind: 'slide', id: M, heading: 'H', body: '' })).toMatchObject({ heading: 'H', body: '' });
    expect(GeneratedEdit.safeParse({ kind: 'status', id: M }).success).toBe(false);
    expect(GeneratedEdit.safeParse({ kind: 'ctaToLast', id: M }).success).toBe(false);
  });
});
