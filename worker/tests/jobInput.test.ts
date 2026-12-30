/* The worker builds every job's input from the job owner's rows, never from the job's `input` column: ownership of
   the project and post, the post belonging to the job's project, exact photo paths, and the same fields and limits
   the app used to send. */
import { describe, expect, it } from 'vitest';
import { INPUT_SCHEMAS } from '../src/contract.ts';
import { buildJobInput, strategySummary, type JobRef } from '../src/jobInput.ts';
import {
  CONTENT, M1, M2, OTHER, PROJECT, USER, angle, contentRow, folder, mediaRow, memoryRows, project, projectRow, story,
} from './helpers.ts';

const M3 = '66666666-6666-4666-8666-666666666666';
const LOOK = '99999999-9999-4999-8999-999999999991';
const LOOK2 = '99999999-9999-4999-8999-999999999992';
const OTHER_PROJECT = '77777777-7777-4777-8777-777777777778';
const job = (kind: JobRef['kind'], over: Partial<JobRef> = {}): JobRef => ({
  user_id: USER, project_id: PROJECT, content_project_id: kind === 'strategy' || kind === 'followups' ? null : CONTENT, kind, ...over,
});
const analysis = (summary: string, calmArea = 'top') => ({ summary, subjects: ['apa'], brightness: 'mid', tone: 'cool', calmArea, cautions: ['fata'], order: 0, mode: 'mock' });
const sections = { positioning: { body: 'Mama care alearga.', said: 'mama', hypothesis: '' }, uvp: { body: '', said: '', hypothesis: '' }, audience: { body: 'b', said: 'mame', hypothesis: 'h' } };

describe('project jobs (followups, strategy)', () => {
  it('reads the creator\'s saved answers and answered follow-ups only', async () => {
    const rows = memoryRows({ projects: [projectRow(project, {
      profile: { enjoy: 'alerg', empty: '  ', n: 5 },
      followups: [{ id: 'a', question: 'Ce nu arati?', answer: 'Fetele copiilor' }, { id: 'b', question: 'Sarit?', answer: 'x', skipped: true }, { id: 'c', question: 'Gol?', answer: ' ' }, { question: 'fara id' }],
    })] });
    const { input, files } = await buildJobInput(job('followups'), rows);
    expect(files).toEqual([]);
    const parsed = INPUT_SCHEMAS.followups.parse(input);
    expect(parsed.project.info).toMatchObject({ creatorName: 'Ilinca Pavel', followers: 690 });
    expect(parsed.project.profile).toEqual({ enjoy: 'alerg' });
    expect(parsed.project.followupAnswers).toEqual([{ question: 'Ce nu arati?', answer: 'Fetele copiilor' }]);
  });

  it('dates a strategy by the day the job was created', async () => {
    const { input } = await buildJobInput(job('strategy', { created_at: '2026-12-30T23:59:00.000+00:00' }), memoryRows());
    expect(INPUT_SCHEMAS.strategy.parse(input).today).toBe('2026-12-30');
    const { input: noDate } = await buildJobInput(job('strategy', { created_at: null }), memoryRows());
    expect((noDate as { today?: string }).today).toBeUndefined();
  });

  it('refuses a project of another user, a missing one, ids that are not UUIDs, and stored data off the contract', async () => {
    const theirs = memoryRows({ projects: [projectRow(project, { user_id: OTHER })] });
    await expect(buildJobInput(job('strategy'), theirs)).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('strategy', { project_id: OTHER_PROJECT }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('strategy', { project_id: `${PROJECT}/../x` }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('strategy', { user_id: USER.toUpperCase() + 'X' }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('followups'), memoryRows({ projects: [projectRow(project, { platform: 'myspace' })] }))).rejects.toThrow('invalid_input');
  });
});

describe('post jobs: ownership', () => {
  it('needs a post, of the same user, in the job\'s project', async () => {
    await expect(buildJobInput(job('angles', { content_project_id: null }), memoryRows())).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('angles'), memoryRows({ content: [contentRow({ user_id: OTHER })] }))).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('generate'), memoryRows({ content: [contentRow({ project_id: OTHER_PROJECT })] }))).rejects.toThrow('invalid_input');
    await expect(buildJobInput(job('image_analysis', { content_project_id: 'not-a-uuid' }), memoryRows())).rejects.toThrow('invalid_input');
  });

  it('never uses a media row of another user or post, even if a query returned one', async () => {
    const rows = memoryRows();
    const leaky = { ...rows, media: async () => [mediaRow(M1, 0), mediaRow(M2, 1, { user_id: OTHER }), mediaRow(M3, 2, { content_project_id: OTHER })] };
    const { input, files } = await buildJobInput(job('image_analysis'), leaky);
    expect((input as { media: { mediaId: string }[] }).media.map((m) => m.mediaId)).toEqual([M1]);
    expect(files).toEqual([{ mediaId: M1, path: `${folder}/${M1}.jpg` }]);
  });

  it('refuses any stored path that is not exactly the photo\'s place (encoded dots, other folders, wrong id)', async () => {
    const bad = [
      { storage_path: `${USER}/%2e%2e/${OTHER}/${PROJECT}/${CONTENT}/${M1}.jpg` },
      { storage_path: `${USER}/${OTHER_PROJECT}/${CONTENT}/${M1}.jpg` },
      { storage_path: `${folder}/${M2}.jpg` },
      { preview_path: `${folder}/${M1}.jpg` }, // a preview must be the .preview.jpg next to it
      { preview_path: `${OTHER}/${PROJECT}/${CONTENT}/${M1}.preview.jpg` },
    ];
    for (const over of bad) {
      await expect(buildJobInput(job('generate'), memoryRows({ media: [mediaRow(M1, 0, over)] })), JSON.stringify(over)).rejects.toThrow('media_not_owned');
    }
  });
});

describe('image_analysis', () => {
  it('sends photos without an analysis, previews first, never videos or unreadable originals, at most 10', async () => {
    const media = [
      mediaRow(M1, 0, { preview_path: `${folder}/${M1}.preview.jpg`, mime_type: 'image/webp', storage_path: `${folder}/${M1}.webp` }),
      mediaRow(M2, 1, { analysis: analysis('deja') }),
      mediaRow(M3, 2, { kind: 'video', mime_type: 'video/mp4', storage_path: `${folder}/${M3}.mp4` }),
      mediaRow(LOOK, 3, { mime_type: 'image/heic', storage_path: `${folder}/${LOOK}.jpg` }),
    ];
    const { input, files } = await buildJobInput(job('image_analysis'), memoryRows({ media }));
    expect(INPUT_SCHEMAS.image_analysis.parse(input).media).toEqual([{ mediaId: M1, mimeType: 'image/jpeg' }]);
    expect(files).toEqual([{ mediaId: M1, path: `${folder}/${M1}.preview.jpg` }]);
  });

  it('nothing left to analyse does not satisfy the contract (the job fails as invalid input)', async () => {
    const { input } = await buildJobInput(job('image_analysis'), memoryRows({ media: [mediaRow(M1, 0, { analysis: analysis('x') })] }));
    expect(INPUT_SCHEMAS.image_analysis.safeParse(input).success).toBe(false);
  });
});

describe('angles and generate', () => {
  const tables = () => ({
    strategies: [
      { user_id: USER, project_id: PROJECT, status: 'draft', sections: { positioning: { body: 'ciorna' } } },
      { user_id: USER, project_id: PROJECT, status: 'approved', sections },
      { user_id: OTHER, project_id: PROJECT, status: 'approved', sections: { positioning: { body: 'altcineva' } } },
    ],
    content: [
      contentRow({ chosen_angle: null }),
      contentRow({ id: '88888888-8888-4888-8888-000000000001', title: 'Alergare', chosen_angle: { ...angle, approach: 'humour' } }),
      contentRow({ id: '88888888-8888-4888-8888-000000000002', title: 'Fara unghi', chosen_angle: null }),
      contentRow({ id: '88888888-8888-4888-8888-000000000003', user_id: OTHER, title: 'Al altcuiva', chosen_angle: angle }),
    ],
    media: [mediaRow(M2, 1, { analysis: analysis('A doua', 'bottom') }), mediaRow(M1, 0, { analysis: analysis('Prima') }), mediaRow(M3, 2, { kind: 'video', mime_type: 'video/mp4', storage_path: `${folder}/${M3}.mp4` })],
  });

  it('angles: the approved strategy, the story, photo summaries in order and other recent posts', async () => {
    const { input, files } = await buildJobInput(job('angles'), memoryRows(tables()));
    const a = INPUT_SCHEMAS.angles.parse(input);
    expect(files).toEqual([]);
    expect(a.strategy).toEqual(strategySummary(sections));
    expect(a.story.story).toBe(story.story);
    expect(a.imageSummaries).toEqual(['Prima', 'A doua']);
    expect(a.recent).toEqual([{ title: 'Alergare', approach: 'humour' }]);
    expect(a.format).toBe('ig-carousel');
  });

  it('generate: the chosen angle, the post\'s look (else the project default), photos in slide order', async () => {
    const t = tables();
    t.content[0] = contentRow({ look_id: LOOK2 });
    const looks = [
      { id: LOOK, user_id: USER, project_id: PROJECT, name: 'Implicit' },
      { id: LOOK2, user_id: USER, project_id: OTHER_PROJECT, name: 'Din alt proiect' },
    ];
    const rows = memoryRows({ ...t, looks, projects: [projectRow(project, { default_look_id: LOOK })] });
    const { input, files } = await buildJobInput(job('generate'), rows);
    const g = INPUT_SCHEMAS.generate.parse(input);
    expect(g.angle).toEqual({ name: angle.name, approach: angle.approach, objective: angle.objective, line: angle.line, why: angle.why });
    expect(g.lookName).toBe('Implicit'); // the post's look is in another project: not used
    expect(g.media.map((m) => m.mediaId)).toEqual([M1, M2]);
    expect(files.map((f) => f.path)).toEqual([`${folder}/${M1}.jpg`, `${folder}/${M2}.jpg`]);
    expect(g.videos).toBe(1);
    expect(g.imageSummaries).toEqual([{ mediaId: M1, summary: 'Prima', calmArea: 'top', cautions: ['fata'] }, { mediaId: M2, summary: 'A doua', calmArea: 'bottom', cautions: ['fata'] }]);
  });

  it('generate needs a chosen angle', async () => {
    await expect(buildJobInput(job('generate'), memoryRows({ content: [contentRow({ chosen_angle: { name: 'x' } })] }))).rejects.toThrow('invalid_input');
  });
});

describe('strategySummary', () => {
  it('joins what was said, the body and the hypothesis, and drops empty sections', () => {
    const s = strategySummary(sections);
    expect(s.audience).toBe('Said: mame\nb\nHypothesis: h');
    expect(s.positioning).toBe('Said: mama\nMama care alearga.');
    expect(s.uvp).toBeUndefined();
    expect(strategySummary('nope')).toEqual({});
  });
});
