/* Step 4: the content jobs (image_analysis, angles, generate). Prompt builders, the output checks, the mock
   (AI_MODE=mock) and full jobs through the CLI path with spawn and the photo download mocked (the real claude is
   never run). */
import { describe, expect, it, vi } from 'vitest';
import { checkAngles, checkGenerate, checkImageAnalysis, normaliseHashtag } from '../src/checks.ts';
import { claudeArgs, runClaude } from '../src/claude.ts';
import { INPUT_SCHEMAS, RESULT_SCHEMAS, hasRoDiacritics, resultJsonSchema, type JobResult } from '../src/contract.ts';
import { mockAngles, mockGenerate, mockImageAnalysis, readStory, slideRoles } from '../src/mockContent.ts';
import { processJob, type ClaimedJob, type Deps } from '../src/process.ts';
import { streamJsonLine, systemPrompt, userContent } from '../src/prompts.ts';
import { CONTENT, JPEG, M1, M2, OTHER, PROJECT, USER, anglesInput, fakeSpawn, folder, generateInput, media, mediaRow, memoryRows, project } from './helpers.ts';

const M3 = '66666666-6666-4666-8666-666666666666';
/** Inputs as the worker sees them: parsed by the shared schema (defaults filled). */
const A = (o: Record<string, unknown> = {}) => INPUT_SCHEMAS.angles.parse(anglesInput(o));
const G = (v: unknown) => INPUT_SCHEMAS.generate.parse(v);
const silentLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const roStory = {
  story: 'Pozele sunt de azi-dimineata, de la 6, de la bazin. N-aveam deloc chef sa ma trezesc si sa merg la inot, dar m-am dus oricum. Acum ma simt bine cu mine. Vreau sa transmit ca motivatia nu vine mereu inaintea actiunii.',
  happened: '', emotion: 'mandrie linistita', message: '', reaction: '', particular: '', instructions: '',
};
const momProject = { ...project, audience: { ideal: 'Mame tinere care vor sa se miste din nou', problems: 'Nu au timp si se simt vinovate' } };

const generateResult = (ids: string[]): JobResult<'generate'> => ({
  hooks: [1, 2, 3, 4, 5].map((i) => ({ text: `Deschidere ${i}`, type: 'curiosity' as const, why: 'x' })),
  slides: ids.map((mediaId, i) => ({ mediaId, role: 'development' as const, heading: `Slide ${i + 1}`, body: '' })),
  captions: [{ kind: 'community', text: 'c' }, { kind: 'short', text: 's' }, { kind: 'story', text: 'p' }],
  ctas: [{ type: 'question', text: 'q' }, { type: 'save', text: 's' }, { type: 'share', text: 'h' }],
  hashtags: ['inot dimineata', '#inot', '##inot', '#'], keywords: [' inot ', 'inot'],
});

describe('prompt builders for content jobs', () => {
  it('image analysis: describe only what is visible, calm area, cautions, a suggested order, never alter photos', () => {
    const s = systemPrompt('image_analysis', 'ro');
    expect(s).toMatch(/Describe only what you can see; never invent/);
    expect(s).toMatch(/calmArea/);
    expect(s).toMatch(/cautions/);
    expect(s).toMatch(/suggestedOrder: every mediaId once/);
    expect(s).toMatch(/Never suggest editing, cropping, retouching or filtering/);
  });
  it('angles: grounded in the story, photos and strategy; varied approaches; exactly one weak idea with a stronger one', () => {
    const s = systemPrompt('angles', 'en');
    expect(s).toMatch(/imageSummaries/);
    expect(s).toMatch(/approved strategy/);
    expect(s).toMatch(/Do not default to motivation/);
    expect(s).toMatch(/exactly one weak idea, marked weak=true/);
    expect(s).toMatch(/betterId/);
    expect(s).toMatch(/recent lists the creator's recent posts/);
  });
  it('generate: one slide per photo in order, narrative roles, no repeats, three caption kinds, no stuffing, photos never misdescribed', () => {
    for (const l of ['ro', 'en'] as const) {
      const s = systemPrompt('generate', l);
      expect(s).toMatch(/exactly one slide per photo in media, in the same order/);
      expect(s).toMatch(/never the same text twice/);
      expect(s).toMatch(/"short".*"story".*"community"/);
      expect(s).toMatch(/never stuff/);
      expect(s).toMatch(/never claim the photos show something they do not/);
      expect(s).toMatch(/Avoid generic motivational quotes/);
    }
    expect(systemPrompt('generate', 'ro')).toMatch(/Hashtags are Romanian-language tags, also without diacritics/);
    expect(systemPrompt('generate', 'en')).not.toMatch(/diacritics/);
  });
  it('photos go in order as labelled image blocks after the data; storage paths never reach the model', () => {
    const imgs = [{ mediaId: M1, mediaType: 'image/jpeg' as const, base64: 'AAAA' }, { mediaId: M2, mediaType: 'image/png' as const, base64: 'BBBB' }];
    const blocks = userContent('generate', 'ro', { media: [{ mediaId: M1 }, { mediaId: M2 }] }, imgs);
    expect(blocks.map((b) => b.type)).toEqual(['text', 'text', 'image', 'text', 'image']);
    expect((blocks[1] as { text: string }).text).toBe(`Photo 1 of 2, mediaId=${M1}`);
    expect((blocks[3] as { text: string }).text).toBe(`Photo 2 of 2, mediaId=${M2}`);
    expect(JSON.stringify(blocks)).not.toMatch(/storagePath|\.jpg/);
  });
  it('the JSON schemas tell the model the content rules', () => {
    expect(JSON.stringify(resultJsonSchema('generate'))).toContain('Exactly one slide per photo');
    expect(JSON.stringify(resultJsonSchema('image_analysis'))).toContain('Every mediaId once');
    expect(JSON.stringify(resultJsonSchema('angles'))).toContain('the id of the stronger angle');
  });
});

describe('output checks', () => {
  const ia = (ids: string[], order: string[]): JobResult<'image_analysis'> => ({
    images: ids.map((mediaId) => ({ mediaId, summary: 's', subjects: [], brightness: 'mid', tone: 'warm', calmArea: 'top', cautions: [] })), suggestedOrder: order,
  });
  it('image analysis must cover every photo exactly once; a bad suggested order falls back to the given one', () => {
    const input = { media: media([M1, M2]) };
    expect(checkImageAnalysis(input, ia([M2, M1], [M2, M1])).images.map((x) => x.mediaId)).toEqual([M1, M2]);
    expect(checkImageAnalysis(input, ia([M1, M2], [M2, M2])).suggestedOrder).toEqual([M1, M2]);
    expect(() => checkImageAnalysis(input, ia([M1], [M1]))).toThrow('invalid_output');
    expect(() => checkImageAnalysis(input, ia([M1, M1], [M1]))).toThrow('invalid_output');
    expect(() => checkImageAnalysis(input, ia([M1, M3], [M1]))).toThrow('invalid_output');
  });

  it('generate: exactly one slide per photo, in order', () => {
    const input = generateInput([M1, M2, M3]);
    expect(() => checkGenerate(G(input), generateResult([M1, M2, M3]))).not.toThrow();
    expect(() => checkGenerate(G(input), generateResult([M1, M3, M2]))).toThrow('invalid_output');
    expect(() => checkGenerate(G(input), generateResult([M1, M2]))).toThrow('invalid_output');
    expect(() => checkGenerate(G(input), generateResult([M1, M2, M3, M3]))).toThrow('invalid_output');
  });

  it('generate: one caption of each kind, no repeated slide text, at least five distinct hooks', () => {
    const input = generateInput([M1, M2]);
    const r = generateResult([M1, M2]);
    expect(() => checkGenerate(G(input), { ...r, captions: [r.captions[0]!, r.captions[0]!, r.captions[1]!] })).toThrow('invalid_output');
    expect(() => checkGenerate(G(input), { ...r, slides: r.slides.map((s) => ({ ...s, heading: '*Same* text' })) })).toThrow('invalid_output');
    expect(() => checkGenerate(G(input), { ...r, hooks: r.hooks.map((h) => ({ ...h, text: 'Same' })) })).toThrow('invalid_output');
  });

  it('generate: corrects first/last roles, slide 1 = the first hook, hook line breaks, hashtag spelling, caption order', () => {
    const r = generateResult([M1, M2, M3]);
    r.hooks[0]!.text = 'Ora 6.\nZero chef.';
    r.slides[1]!.role = 'hook';
    const out = checkGenerate(G(generateInput([M1, M2, M3])), r);
    expect(out.slides.map((s) => s.role)).toEqual(['hook', 'development', 'cta']);
    expect(out.slides[0]!.heading).toBe('Ora 6. Zero chef.');
    expect(out.hooks[0]!.text).toBe('Ora 6. Zero chef.');
    expect(out.hashtags).toEqual(['#inotdimineata', '#inot']);
    expect(out.keywords).toEqual(['inot']);
    expect(out.captions.map((c) => c.kind)).toEqual(['short', 'story', 'community']);
    /* A highlighted version of the hook is kept. */
    const r2 = generateResult([M1, M2]);
    r2.slides[0]!.heading = '*Deschidere* 1';
    expect(checkGenerate(G(generateInput([M1, M2])), r2).slides[0]!.heading).toBe('*Deschidere* 1');
    expect(normaliseHashtag(' #mami cu  copii ')).toBe('#mamicucopii');
  });

  it('angles: unique ids, at least three usable angles, a stronger-angle reference only to a usable one', () => {
    const a = mockAngles(A({ story: roStory }), 'ro');
    expect(checkAngles(a).angles.find((x) => x.id === 'quote')?.betterId).toBe('story');
    const dangling = { angles: a.angles.map((x) => (x.weak ? { ...x, betterId: 'nope' } : { ...x, better: 'leftover' })) };
    const fixed = checkAngles(dangling);
    expect(fixed.angles.find((x) => x.weak)?.betterId).toBe('');
    expect(fixed.angles.filter((x) => !x.weak).every((x) => x.better === '')).toBe(true);
    expect(() => checkAngles({ angles: [...a.angles, a.angles[0]!] })).toThrow('invalid_output');
    expect(() => checkAngles({ angles: a.angles.map((x) => ({ ...x, weak: true })) })).toThrow('invalid_output');
  });
});

describe('mock content (AI_MODE=mock)', () => {
  it('reads the story in both languages: the activity, the time, low motivation, the message', () => {
    const d = readStory(roStory, 'ro');
    expect(d).toMatchObject({ act: 'swim', time: '6:00', lowMot: true });
    expect(d.message).toBe('Motivatia nu vine mereu inaintea actiunii');
    const e = readStory({ ...roStory, story: 'These pictures were taken at 6 AM at the pool. I had no motivation but went anyway.' }, 'en');
    expect(e).toMatchObject({ act: 'swim', time: '6 AM', lowMot: true });
  });

  it('angles: grounded in the story, one challenged quote pointing at the story angle, a repeat note, valid and without diacritics', () => {
    const r = mockAngles(A({ project: momProject, story: roStory, recent: [{ title: 'Alergare la 5', approach: 'humour' }] }), 'ro');
    expect(RESULT_SCHEMAS.angles.safeParse(r).success).toBe(true);
    expect(hasRoDiacritics(JSON.stringify(r))).toBe(false);
    expect(r.angles.find((a) => a.id === 'story')?.line).toBe('6:00. Fara chef. M-am dus oricum.');
    expect(r.angles.find((a) => a.id === 'relatable')?.name).toBe('Maternitate in care te regasesti');
    expect(r.angles.filter((a) => a.weak).map((a) => a.id)).toEqual(['quote']);
    expect(r.angles.find((a) => a.id === 'humour')?.repeat).toContain('Alergare la 5');
    expect(r.angles[0]?.id).not.toBe('story'); // rotated because there is a recent post
    /* A thin story gets a challenge to add detail first. */
    expect(mockAngles(A({ story: { ...roStory, story: 'Am fost la bazin.' } }), 'ro').angles[0]).toMatchObject({ id: 'thin', weak: true, betterId: '' });
  });

  it('generate: one slide per photo with narrative roles, distinct headings, three captions, Romanian tags, both languages', () => {
    const ids = [M1, M2, M3, '77777777-7777-4777-8777-777777777777', '88888888-8888-4888-8888-888888888888', '99999999-9999-4999-8999-999999999999', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'];
    for (const l of ['ro', 'en'] as const) {
      const input = { ...generateInput(ids), project: momProject, story: roStory, angle: { name: 'Poveste', approach: 'storytelling', objective: 'trust', line: '6:00. Fara chef. M-am dus oricum.', why: '' } };
      const r = mockGenerate(G(input), l);
      expect(RESULT_SCHEMAS.generate.safeParse(r).success, l).toBe(true);
      const checked = checkGenerate(G(input), r); // the mock passes the same checks as the model
      expect(checked.slides.map((s) => s.role)).toEqual(slideRoles(7));
      expect(checked.slides.map((s) => s.mediaId)).toEqual(ids);
      expect(checked.hooks[0]!.text).toBe('6:00. Fara chef. M-am dus oricum.');
      if (l === 'ro') {
        expect(hasRoDiacritics(JSON.stringify(r))).toBe(false);
        expect(r.hashtags).toContain('#inot');
        expect(r.hashtags).toContain('#mamicasportiva');
      }
    }
    expect(slideRoles(1)).toEqual(['hook']);
    expect(slideRoles(5)).toEqual(['hook', 'context', 'development', 'payoff', 'cta']);
  });

  it('image analysis says plainly that it did not look at the photos', () => {
    const r = mockImageAnalysis({ media: media([M1, M2]) }, 'ro');
    expect(r.images[0]!.summary).toMatch(/^Analiza simulata: AI-ul nu a vazut inca fotografia 1/);
    expect(r.suggestedOrder).toEqual([M1, M2]);
    expect(mockImageAnalysis({ media: media([M1]) }, 'en').images[0]!.summary).toMatch(/^Mock analysis/);
  });
});

describe('a generate job through the CLI path (spawn and download mocked)', () => {
  const job = (over: Partial<ClaimedJob> = {}): ClaimedJob => ({ id: 'job-g', user_id: USER, project_id: PROJECT, content_project_id: CONTENT, kind: 'generate', lang: 'ro', attempts: 1, ...over });
  const run = (stdout: string, calls: ReturnType<typeof fakeSpawn>) => async (kind: 'generate', lang: 'ro', input: unknown, images: Parameters<typeof userContent>[3]) =>
    runClaude({ bin: 'claude', args: claudeArgs({ model: 'sonnet', schema: resultJsonSchema(kind), system: systemPrompt(kind, lang) }), stdin: streamJsonLine(userContent(kind, lang, input, images)), timeoutMs: 5000, env: { PATH: '/usr/bin', SUPABASE_SECRET_KEY: 'sb_secret_never' }, spawn: calls.spawn });

  it('downloads the owner\'s photos, sends them in order, checks the answer, strips diacritics, completes', async () => {
    const answer = generateResult([M1, M2]);
    answer.hooks[0]!.text = 'Ora 6. Țintă: bazinul.';
    const fs = fakeSpawn(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, structured_output: answer }) + '\n');
    const download = vi.fn(async (_path: string) => JPEG);
    const complete = vi.fn().mockResolvedValue(true);
    const d: Deps = { queue: { complete, fail: vi.fn() }, rows: memoryRows(), download, run: run('', fs) as never, mode: 'claude', model: 'sonnet', maxImageBytes: 1000, log: silentLog };
    expect(await processJob(job(), d)).toBe('done');
    expect(download.mock.calls.map((c) => c[0])).toEqual([`${folder}/${M1}.jpg`, `${folder}/${M2}.jpg`]);
    const stdin = fs.calls[0]!.stdin;
    expect(stdin).not.toContain('storagePath');
    expect(stdin).toContain(`Photo 1 of 2, mediaId=${M1}`);
    expect(fs.calls[0]!.env.SUPABASE_SECRET_KEY).toBeUndefined();
    const data = complete.mock.calls[0]![1].data as JobResult<'generate'>;
    expect(data.hooks[0]!.text).toBe('Ora 6. Tinta: bazinul.');
    expect(data.slides[0]!.heading).toBe('Ora 6. Tinta: bazinul.');
    expect(data.hashtags).toEqual(['#inotdimineata', '#inot']);
  });

  it('a stored photo path outside the post\'s folder fails the job before any download or model call', async () => {
    const fs = fakeSpawn('');
    const download = vi.fn();
    const fail = vi.fn().mockResolvedValue('error');
    const rows = memoryRows({ media: [mediaRow(M1, 0), mediaRow(M2, 1, { preview_path: `${USER}/%2e%2e/${OTHER}/${PROJECT}/${CONTENT}/${M2}.preview.jpg` })] });
    const d: Deps = { queue: { complete: vi.fn(), fail }, rows, download, run: run('', fs) as never, mode: 'claude', model: 'sonnet', maxImageBytes: 1000, log: silentLog };
    expect(await processJob(job(), d)).toBe('failed');
    expect(fail).toHaveBeenCalledWith('job-g', 'media_not_owned', null);
    expect(download).not.toHaveBeenCalled();
    expect(fs.calls).toHaveLength(0);
  });

  it('slides out of order from the model: retried as invalid output, nothing stored', async () => {
    const fs = fakeSpawn(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, structured_output: generateResult([M2, M1]) }) + '\n');
    const complete = vi.fn();
    const fail = vi.fn().mockResolvedValue('queued');
    const d: Deps = { queue: { complete, fail }, rows: memoryRows(), download: vi.fn(async () => JPEG), run: run('', fs) as never, mode: 'claude', model: 'sonnet', maxImageBytes: 1000, log: silentLog };
    expect(await processJob(job(), d)).toBe('retry');
    expect(fail).toHaveBeenCalledWith('job-g', 'invalid_output', expect.any(Number));
    expect(complete).not.toHaveBeenCalled();
  });

  it('mock mode never downloads photos and still checks the owner', async () => {
    const download = vi.fn();
    const complete = vi.fn().mockResolvedValue(true);
    const { mockResult } = await import('../src/mock.ts');
    const d: Deps = { queue: { complete, fail: vi.fn() }, rows: memoryRows(), download, run: async (k, l, i) => mockResult(k, i, l), mode: 'mock', model: null, maxImageBytes: 1000, log: silentLog };
    expect(await processJob(job({ kind: 'image_analysis' }), d)).toBe('done');
    expect(download).not.toHaveBeenCalled();
    expect(complete.mock.calls[0]![1].mode).toBe('mock');
  });
});
