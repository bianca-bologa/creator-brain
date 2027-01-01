/* Reel jobs (Part 3): the input comes only from the job owner's reel, project, approved strategy and the reel's own
   items; a reel of another user or project, or a target item of another reel or kind, fails the job before any
   model call. Results are checked (no repeats, at most "count") and Romanian loses its diacritics. Mock results are
   plausible and new on every batch. */
import { describe, expect, it, vi } from 'vitest';
import { INPUT_SCHEMAS, RESULT_SCHEMAS, hasRoDiacritics, resultJsonSchema, type JobInput } from '../src/contract.ts';
import { checkReelDescriptions, checkReelHooks } from '../src/checks.ts';
import { buildJobInput, type JobRef } from '../src/jobInput.ts';
import { silentLog } from '../src/log.ts';
import { mockReelDescriptions, mockReelHooks, shortTopic } from '../src/mockReels.ts';
import { processJob, type ClaimedJob, type Deps } from '../src/process.ts';
import { systemPrompt } from '../src/prompts.ts';
import { CONTENT, OTHER, PROJECT, REEL, USER, memoryRows, project, projectRow, reelItem, reelRow } from './helpers.ts';

const H1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const H2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const D1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const OTHER_PROJECT = '77777777-7777-4777-8777-777777777778';
const OTHER_REEL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';

const job = (kind: 'reel_hooks' | 'reel_descriptions', over: Partial<JobRef> = {}): JobRef => ({
  user_id: USER, project_id: PROJECT, content_project_id: null, reel_id: REEL, reel_item_id: null, kind, ...over,
});

describe('reel job input', () => {
  it('works without onboarding or strategy: only the reel\'s own inputs and an empty project', async () => {
    const bare = projectRow({ info: { name: 'Nou', creatorName: '', platform: 'instagram', followers: null, country: '', primaryLanguage: '', accountStatus: 'new' }, profile: {}, audience: {}, objectives: {}, extra: '' });
    const { input, files } = await buildJobInput(job('reel_hooks'), memoryRows({ projects: [bare] }));
    expect(files).toEqual([]);
    const p = INPUT_SCHEMAS.reel_hooks.parse(input);
    expect(p.strategy).toBeNull();
    expect(p.reel).toEqual({ topic: 'Inot la 6 dimineata', videoNotes: 'Intru in apa rece, apoi zambesc.', audience: 'mame ocupate', tones: ['funny', 'direct'], toneNote: '', goal: 'save' });
    expect(p).toMatchObject({ count: 5, avoid: [], replace: null });
  });

  it('uses the approved strategy when there is one', async () => {
    const rows = memoryRows({ strategies: [{ user_id: USER, project_id: PROJECT, status: 'approved', sections: { tone: { body: 'Direct, cu umor.', said: '', hypothesis: '' } } }] });
    const p = INPUT_SCHEMAS.reel_descriptions.parse((await buildJobInput(job('reel_descriptions'), rows)).input);
    expect(p.strategy).toEqual({ tone: 'Direct, cu umor.' });
    expect(p.count).toBe(3);
  });

  it('"generate more" avoids the existing items and stops at 30 per kind', async () => {
    const items = [reelItem(H1, 'hook', 0, { text: 'Primul hook' }), reelItem(H2, 'hook', 1, { text: 'Al doilea', saved: true }), reelItem(D1, 'description', 0, { text: 'Descriere' })];
    const hooks = INPUT_SCHEMAS.reel_hooks.parse((await buildJobInput(job('reel_hooks'), memoryRows({ reelItems: items }))).input);
    expect(hooks.avoid).toEqual(['Primul hook', 'Al doilea']);
    const desc = INPUT_SCHEMAS.reel_descriptions.parse((await buildJobInput(job('reel_descriptions'), memoryRows({ reelItems: items }))).input);
    expect(desc.avoid).toEqual(['Descriere']);
    expect(desc.hooks).toEqual(['Al doilea']); // the saved hooks, when there are any
    const full = Array.from({ length: 28 }, (_, i) => reelItem(`dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12, '0')}`, 'hook', i));
    expect(INPUT_SCHEMAS.reel_hooks.parse((await buildJobInput(job('reel_hooks'), memoryRows({ reelItems: full }))).input).count).toBe(2);
    const cap = [...full, reelItem(H1, 'hook', 28), reelItem(H2, 'hook', 29)];
    await expect(buildJobInput(job('reel_hooks'), memoryRows({ reelItems: cap }))).rejects.toThrow('invalid_input');
  });

  it('regenerating one item: count 1, the item to replace, and only an item of this reel and kind', async () => {
    const items = [reelItem(H1, 'hook', 0, { text: 'Vechi', spoken: 'Zis' }), reelItem(D1, 'description', 0, { text: 'Desc', cta: 'Salveaza' })];
    const p = INPUT_SCHEMAS.reel_hooks.parse((await buildJobInput(job('reel_hooks', { reel_item_id: H1 }), memoryRows({ reelItems: items }))).input);
    expect(p).toMatchObject({ count: 1, replace: { text: 'Vechi', spoken: 'Zis' } });
    const d = INPUT_SCHEMAS.reel_descriptions.parse((await buildJobInput(job('reel_descriptions', { reel_item_id: D1 }), memoryRows({ reelItems: items }))).input);
    expect(d.replace).toEqual({ text: 'Desc', cta: 'Salveaza' });
    await expect(buildJobInput(job('reel_hooks', { reel_item_id: D1 }), memoryRows({ reelItems: items }))).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('reel_hooks', { reel_item_id: H2 }), memoryRows({ reelItems: items }))).rejects.toThrow('invalid_input');
    const foreign = [reelItem(H1, 'hook', 0, { reel_id: OTHER_REEL })];
    await expect(buildJobInput(job('reel_hooks', { reel_item_id: H1 }), memoryRows({ reelItems: foreign }))).rejects.toThrow('invalid_input');
  });

  it('refuses a reel of another user, of another project, a missing or malformed reel id, and a post id', async () => {
    await expect(buildJobInput(job('reel_hooks'), memoryRows({ reels: [reelRow({ user_id: OTHER })] }))).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('reel_hooks'), memoryRows({ reels: [reelRow({ project_id: OTHER_PROJECT })] }))).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('reel_hooks', { reel_id: null }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('reel_hooks', { reel_id: `${REEL}/x` }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('reel_hooks', { content_project_id: CONTENT }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('reel_hooks'), memoryRows({ reels: [reelRow({ topic: '   ' })] }))).rejects.toThrow('invalid_input');
  });

  it('never returns rows of another user or reel, even if a query did', async () => {
    const rows = memoryRows();
    const leaky = { ...rows, reelItems: async () => [reelItem(H1, 'hook', 0, { text: 'mine' }), reelItem(H2, 'hook', 1, { user_id: OTHER, text: 'theirs' }), reelItem(D1, 'hook', 2, { reel_id: OTHER_REEL, text: 'other reel' })] };
    const p = INPUT_SCHEMAS.reel_hooks.parse((await buildJobInput(job('reel_hooks'), leaky)).input);
    expect(p.avoid).toEqual(['mine']);
  });

  it('reads stored values leniently: unknown tones and goals are dropped', async () => {
    const rows = memoryRows({ reels: [reelRow({ tones: ['funny', 'evil', 'funny'], goal: 'hack' })] });
    const p = INPUT_SCHEMAS.reel_hooks.parse((await buildJobInput(job('reel_hooks'), rows)).input);
    expect(p.reel.tones).toEqual(['funny']);
    expect(p.reel.goal).toBe('none');
  });

  it('a non-reel job that names a reel is refused', async () => {
    await expect(buildJobInput({ user_id: USER, project_id: PROJECT, content_project_id: null, kind: 'strategy', reel_id: REEL }, memoryRows())).rejects.toThrow('invalid_input');
  });
});

const input = (over: Partial<JobInput<'reel_hooks'>> = {}): JobInput<'reel_hooks'> => ({
  project: INPUT_SCHEMAS.followups.parse({ project }).project, strategy: null,
  reel: { topic: 'Inot la 6 dimineata', videoNotes: '', audience: '', tones: ['funny'], toneNote: '', goal: 'save' }, count: 5, avoid: [], replace: null, ...over,
});

describe('reel result checks', () => {
  it('hooks: one line each, no repeats of each other, of "avoid" or of the replaced one, at most count', () => {
    const r = checkReelHooks(input({ count: 2, avoid: ['Vechi  hook'], replace: { text: 'Inlocuit', spoken: '' } }), { hooks: [
      { text: 'vechi hook', spoken: '', type: 'story' }, { text: 'Inlocuit', spoken: '', type: 'story' },
      { text: 'Nou\nrand', spoken: 'a\nb', type: 'humour' }, { text: 'NOU RAND', spoken: '', type: 'humour' }, { text: 'Al doilea', spoken: '', type: 'question' }, { text: 'Al treilea', spoken: '', type: 'question' },
    ] });
    expect(r.hooks).toEqual([{ text: 'Nou rand', spoken: 'a b', type: 'humour' }, { text: 'Al doilea', spoken: '', type: 'question' }]);
    expect(() => checkReelHooks(input({ avoid: ['x'] }), { hooks: [{ text: 'X', spoken: '', type: 'story' }] })).toThrow('invalid_output');
  });

  it('descriptions: tidy hashtags, no repeats', () => {
    const di = { ...input(), count: 3, avoid: ['Deja scris'], hooks: [], replace: null } as JobInput<'reel_descriptions'>;
    const r = checkReelDescriptions(di, { descriptions: [
      { text: 'Deja scris', cta: '', hashtags: [] },
      { text: ' Nou ', cta: 'Salveaza\nasta', hashtags: ['inot', '#inot', '# dimineata'] },
    ] });
    expect(r.descriptions).toEqual([{ text: 'Nou', cta: 'Salveaza asta', hashtags: ['#inot', '#dimineata'] }]);
  });
});

describe('reel mocks', () => {
  it('give count plausible items in both languages, new ones when asked again, Romanian without diacritics', () => {
    for (const lang of ['ro', 'en'] as const) {
      const first = mockReelHooks(input(), lang);
      expect(RESULT_SCHEMAS.reel_hooks.safeParse(first).success).toBe(true);
      expect(first.hooks).toHaveLength(5);
      const more = mockReelHooks(input({ avoid: first.hooks.map((h) => h.text) }), lang);
      expect(more.hooks.some((h) => first.hooks.some((f) => f.text === h.text))).toBe(false);
      const di = { ...input(), count: 3, avoid: [], hooks: [], replace: null, reel: { ...input().reel, topic: 'Cum fac paine acasa', videoNotes: 'Framant aluatul.', goal: 'follow' as const } };
      const d = mockReelDescriptions(di, lang);
      expect(RESULT_SCHEMAS.reel_descriptions.safeParse(d).success).toBe(true);
      expect(d.descriptions).toHaveLength(3);
      expect(d.descriptions[0]!.cta).not.toBe('');
      if (lang === 'ro') expect(hasRoDiacritics(JSON.stringify([first, more, d]))).toBe(false);
    }
  });

  it('keep going past the template pool (30 items per kind)', () => {
    let avoid: string[] = [];
    for (let k = 0; k < 6; k++) avoid = [...avoid, ...mockReelHooks(input({ avoid }), 'ro').hooks.map((h) => h.text)];
    expect(new Set(avoid.map((a) => a.toLowerCase())).size).toBe(30);
  });

  it('shorten a long topic at a word', () => {
    expect(shortTopic('Cum am invatat sa inot la 35 de ani, dupa ce mi-a fost frica de apa toata viata mea')).toBe('Cum am invatat sa inot la 35 de ani, dupa ce mi-a fost');
    expect(shortTopic('Paine. Alt text')).toBe('Paine');
  });
});

describe('reel jobs through processJob', () => {
  const claimed = (over: Partial<ClaimedJob> = {}): ClaimedJob => ({ id: 'job-r', user_id: USER, project_id: PROJECT, content_project_id: null, reel_id: REEL, reel_item_id: null, kind: 'reel_hooks', lang: 'ro', attempts: 1, ...over });
  const deps = (over: Partial<Deps> = {}) => {
    const queue = { complete: vi.fn().mockResolvedValue(true), fail: vi.fn().mockResolvedValue('error') };
    const d: Deps = { queue, rows: memoryRows(), download: vi.fn(), run: vi.fn(), mode: 'claude', model: 'sonnet', maxImageBytes: 1000, log: silentLog, ...over };
    return { d, queue };
  };

  it('completes with checked, diacritic-free Romanian; the model sees the reel but never the job\'s input column', async () => {
    const run = vi.fn().mockResolvedValue({ hooks: [{ text: 'Apa rece la 6. Ți-e frică?', spoken: 'Hai să vezi', type: 'question' }] });
    const { d, queue } = deps({ run });
    expect(await processJob(claimed({ input: { reel: { topic: 'injected' } } }), d)).toBe('done');
    const sent = run.mock.calls[0]![2] as JobInput<'reel_hooks'>;
    expect(sent.reel.topic).toBe('Inot la 6 dimineata');
    expect(queue.complete).toHaveBeenCalledWith('job-r', { mode: 'claude', model: 'sonnet', lang: 'ro', data: { hooks: [{ text: 'Apa rece la 6. Ti-e frica?', spoken: 'Hai sa vezi', type: 'question' }] } });
  });

  it('fails permanently for a foreign reel without calling the model', async () => {
    const run = vi.fn();
    const { d, queue } = deps({ run, rows: memoryRows({ reels: [reelRow({ user_id: OTHER })] }) });
    expect(await processJob(claimed(), d)).toBe('failed');
    expect(queue.fail).toHaveBeenCalledWith('job-r', 'invalid_input', null);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('reel prompts and schemas', () => {
  it('have fixed instructions per kind and strict JSON schemas', () => {
    expect(systemPrompt('reel_hooks', 'ro')).toMatch(/WITHOUT diacritics/);
    expect(systemPrompt('reel_descriptions', 'en')).toMatch(/Instagram Reel/);
    const s = resultJsonSchema('reel_hooks') as { additionalProperties?: boolean };
    expect(s.additionalProperties).toBe(false);
  });
});
