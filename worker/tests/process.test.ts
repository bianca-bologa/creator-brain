import { describe, expect, it, vi } from 'vitest';
import { JOB_KINDS, RESULT_SCHEMAS, hasRoDiacritics } from '../src/contract.ts';
import { backoffSeconds } from '../src/errors.ts';
import { assertMediaPath, loadImages, sniffImageType } from '../src/images.ts';
import { startLoop } from '../src/loop.ts';
import { silentLog } from '../src/log.ts';
import { mockResult } from '../src/mock.ts';
import { modelInput, processJob, type ClaimedJob, type Deps } from '../src/process.ts';
import type { WorkerQueue } from '../src/queue.ts';
import { CONTENT, JPEG, M1, M2, OTHER, PROJECT, USER, anglesInput, folder, generateInput, media, mediaRow, memoryRows, project, projectRow } from './helpers.ts';

const job = (over: Partial<ClaimedJob> = {}): ClaimedJob => ({ id: 'job-1', user_id: USER, project_id: PROJECT, content_project_id: null, kind: 'followups', lang: 'ro', attempts: 1, ...over });
const contentJob = (kind: string, over: Partial<ClaimedJob> = {}) => job({ kind, content_project_id: CONTENT, ...over });
const scope = { userId: USER, projectId: PROJECT, contentId: CONTENT };

function deps(over: Partial<Deps> = {}) {
  const queue = { complete: vi.fn().mockResolvedValue(true), fail: vi.fn().mockResolvedValue('queued') };
  const d: Deps = { queue, rows: memoryRows(), download: vi.fn().mockResolvedValue(JPEG), run: vi.fn(), mode: 'claude', model: 'sonnet', maxImageBytes: 1000, log: silentLog, ...over };
  return { d, queue };
}

describe('mock results', () => {
  it('satisfy the contract for every kind, and Romanian has no diacritics', () => {
    const reel = { topic: 'Inot la 6', videoNotes: '', audience: '', tones: ['funny'], toneNote: '', goal: 'follow' };
    const inputs: Record<string, unknown> = {
      followups: { project }, strategy: { project }, image_analysis: { media: media() }, angles: anglesInput(), generate: generateInput(),
      reel_hooks: { project, strategy: null, reel, count: 5 }, reel_descriptions: { project, strategy: null, reel, count: 3 },
    };
    for (const k of JOB_KINDS) for (const l of ['ro', 'en'] as const) {
      const r = mockResult(k, inputs[k], l);
      expect(RESULT_SCHEMAS[k].safeParse(r).success, `${k} ${l}`).toBe(true);
      if (l === 'ro') expect(hasRoDiacritics(JSON.stringify(r)), k).toBe(false);
    }
  });
});

describe('processJob state machine', () => {
  it('done: validates, strips Romanian diacritics, completes with a labelled envelope', async () => {
    const { d, queue } = deps({ run: vi.fn().mockResolvedValue({ questions: [{ id: 'a', question: 'Ce nu vrei să arăți? Țintă?' }] }) });
    expect(await processJob(job(), d)).toBe('done');
    expect(queue.complete).toHaveBeenCalledWith('job-1', { mode: 'claude', model: 'sonnet', lang: 'ro', data: { questions: [{ id: 'a', question: 'Ce nu vrei sa arati? Tinta?' }] } });
  });

  it('keeps English text as written', async () => {
    const { d, queue } = deps({ run: vi.fn().mockResolvedValue({ questions: [{ id: 'a', question: 'Café ă?' }] }) });
    await processJob(job({ lang: 'en' }), d);
    expect(queue.complete.mock.calls[0]?.[1].data.questions[0].question).toBe('Café ă?');
  });

  it('invalid stored data, a missing project or an unknown kind: permanent failure, model never called', async () => {
    const run = vi.fn();
    const { d, queue } = deps({ run, rows: memoryRows({ projects: [projectRow(project, { platform: 'myspace' })] }) });
    expect(await processJob(job(), d)).toBe('retry'); // queue mock says queued
    expect(queue.fail).toHaveBeenLastCalledWith('job-1', 'invalid_input', null);
    await processJob(job({ project_id: '99999999-9999-4999-8999-999999999999' }), deps({ run }).d);
    await processJob(job({ kind: 'rm -rf' }), d);
    expect(queue.fail).toHaveBeenLastCalledWith('job-1', 'invalid_input', null);
    expect(run).not.toHaveBeenCalled();
  });

  it('invalid model output: retried with backoff', async () => {
    const { d, queue } = deps({ run: vi.fn().mockResolvedValue({ questions: 'nope' }) });
    await processJob(job({ attempts: 2 }), d);
    expect(queue.fail).toHaveBeenCalledWith('job-1', 'invalid_output', backoffSeconds('invalid_output', 2));
    expect(queue.complete).not.toHaveBeenCalled();
  });

  it('slides must cover exactly the job\'s photos', async () => {
    const good = mockResult('generate', generateInput(), 'ro');
    const extra = { ...good, slides: [...(good.slides as object[]), { mediaId: '99999999-9999-4999-8999-999999999999', role: 'cta', heading: 'x', body: '' }] };
    const { d, queue } = deps({ run: vi.fn().mockResolvedValue(extra) });
    await processJob(contentJob('generate'), d);
    expect(queue.fail).toHaveBeenCalledWith('job-1', 'invalid_output', expect.any(Number));
  });

  it('ignores the job\'s input column: a path smuggled into it is never downloaded', async () => {
    /* Before: the worker trusted input.media[].storagePath, and "<owner>/%2e%2e/<victim>/..." passed the owner check. */
    const download = vi.fn().mockResolvedValue(JPEG);
    const run = vi.fn().mockResolvedValue(mockResult('image_analysis', { media: media() }, 'en'));
    const { d } = deps({ download, run });
    const smuggled = { media: [{ mediaId: M1, storagePath: `${USER}/%2e%2e/${OTHER}/p/c/m.jpg`, mimeType: 'image/jpeg' }] };
    expect(await processJob(contentJob('image_analysis', { lang: 'en', input: smuggled }), d)).toBe('done');
    expect(download.mock.calls.map((c) => c[0])).toEqual([`${folder}/${M1}.jpg`, `${folder}/${M2}.jpg`]);
  });

  it('a stored path that is not exactly the photo\'s place: permanent failure before any download or model call', async () => {
    for (const path of [`${USER}/%2e%2e/${OTHER}/${PROJECT}/${CONTENT}/${M1}.jpg`, `${OTHER}/${PROJECT}/${CONTENT}/${M1}.jpg`, `${folder}/../${M1}.jpg`]) {
      const download = vi.fn(); const run = vi.fn();
      const { d, queue } = deps({ download, run, rows: memoryRows({ media: [mediaRow(M1, 0, { storage_path: path })] }) });
      await processJob(contentJob('image_analysis'), d);
      expect(queue.fail, path).toHaveBeenCalledWith('job-1', 'media_not_owned', null);
      expect(download).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    }
  });

  it('mock mode checks the paths too, without downloading', async () => {
    const download = vi.fn();
    const { d, queue } = deps({ download, mode: 'mock', run: vi.fn(), rows: memoryRows({ media: [mediaRow(M1, 0, { preview_path: `${USER}/%2e%2e/${OTHER}/x.preview.jpg` })] }) });
    await processJob(contentJob('image_analysis'), d);
    expect(queue.fail).toHaveBeenCalledWith('job-1', 'media_not_owned', null);
    expect(download).not.toHaveBeenCalled();
  });

  it('passes photos as image blocks and hides storage paths from the model', async () => {
    const run = vi.fn().mockResolvedValue(mockResult('image_analysis', { media: media() }, 'en'));
    const { d } = deps({ run });
    expect(await processJob(contentJob('image_analysis', { lang: 'en' }), d)).toBe('done');
    const [, , modelIn, images] = run.mock.calls[0] ?? [];
    expect(images.map((i: { mediaId: string }) => i.mediaId)).toEqual([M1, M2]);
    expect(JSON.stringify(modelIn)).not.toMatch(/storagePath|\.jpg|mimeType/);
    expect(modelInput('image_analysis', { media: media() })).toEqual({ media: [{ mediaId: M1 }, { mediaId: M2 }] });
  });

  it('angles report the story they were written for (read from the post, not from the job)', async () => {
    const { d, queue } = deps({ mode: 'mock', run: vi.fn(async (k, l, i) => mockResult(k, i, l)) });
    expect(await processJob(contentJob('angles', { input: { story: { story: 'smuggled' } } }), d)).toBe('done');
    expect(queue.complete.mock.calls[0]?.[1].basis).toEqual({ story: anglesInput().story.story });
  });

  it('rate limits back off for longer; a lost job is reported', async () => {
    const { JobError } = await import('../src/errors.ts');
    const { d, queue } = deps({ run: vi.fn().mockRejectedValue(new JobError('rate_limited')) });
    await processJob(job(), d);
    expect(queue.fail).toHaveBeenCalledWith('job-1', 'rate_limited', 900);
    const lost = deps({ run: vi.fn().mockResolvedValue({ questions: [{ id: 'a', question: 'q' }] }) });
    lost.queue.complete.mockResolvedValue(false);
    expect(await processJob(job(), lost.d)).toBe('lost');
  });

  it('unexpected errors become internal and are retried', async () => {
    const { d, queue } = deps({ run: vi.fn().mockRejectedValue(new Error('boom with user text')) });
    await processJob(job(), d);
    expect(queue.fail).toHaveBeenCalledWith('job-1', 'internal', expect.any(Number));
  });
});

describe('backoff', () => {
  it('grows and is capped', () => {
    expect([1, 2, 3, 4, 5].map((a) => backoffSeconds('timeout', a))).toEqual([30, 120, 480, 1800, 1800]);
    expect(backoffSeconds('worker_shutdown', 3)).toBe(0);
  });
});

describe('images', () => {
  it('checks the real file signature and size', async () => {
    expect(sniffImageType(JPEG)).toBe('image/jpeg');
    expect(sniffImageType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    const files = [{ mediaId: M1, path: `${folder}/${M1}.jpg` }];
    await expect(loadImages(files, scope, async () => new TextEncoder().encode('<html>'), 1000)).rejects.toThrow('media_type');
    await expect(loadImages(files, scope, async () => new Uint8Array(2000).fill(0xff), 1000)).rejects.toThrow('media_too_large');
    await expect(loadImages(files, scope, async () => null, 1000)).rejects.toThrow('media_missing');
    await expect(loadImages(files, scope, async () => JPEG, 1000)).resolves.toHaveLength(1);
  });

  it('accepts only the exact path of the job\'s photo, and checks all of them before the first download', async () => {
    const download = vi.fn(async () => JPEG);
    const bad = [{ mediaId: M1, path: `${folder}/${M1}.jpg` }, { mediaId: M2, path: `${USER}/%2e%2e/${OTHER}/${PROJECT}/${CONTENT}/${M2}.jpg` }];
    await expect(loadImages(bad, scope, download, 1000)).rejects.toThrow('media_not_owned');
    expect(download).not.toHaveBeenCalled();
    expect(() => assertMediaPath(`${folder}/${M1}.preview.jpg`, scope, M1)).not.toThrow();
    const rejected = [
      `${USER}/%2e%2e/${OTHER}/p/c/m.jpg`, `${USER}/%2E%2E/${OTHER}/${PROJECT}/${CONTENT}/${M1}.jpg`, `${USER}/../${OTHER}/${PROJECT}/${CONTENT}/${M1}.jpg`,
      `${folder}/./${M1}.jpg`, `${folder}//${M1}.jpg`, `${folder}/${M1}.jpg?x=1`, `${folder}/${M1}.jpg#x`, `${folder}\\${M1}.jpg`,
      `${folder}/${M1}.JPG`, `${folder}/${M1}.svg`, `${folder}/${M2}.jpg`, `/${folder}/${M1}.jpg`,
      `${OTHER}/${PROJECT}/${CONTENT}/${M1}.jpg`, `${USER}/${OTHER}/${CONTENT}/${M1}.jpg`, `${USER}/${PROJECT}/${OTHER}/${M1}.jpg`,
      `${folder}/${M1}.jpg\n`, ` ${folder}/${M1}.jpg`, `${folder}/${M1}%2ejpg`, '', 42, null,
    ];
    for (const p of rejected) expect(() => assertMediaPath(p, scope, M1), JSON.stringify(p)).toThrow('media_not_owned');
    const hex = 'abcdef01-2345-4678-89ab-cdef01234567';
    expect(() => assertMediaPath(`${folder}/${hex}.jpg`, scope, hex)).not.toThrow();
    expect(() => assertMediaPath(`${folder}/${hex.toUpperCase()}.jpg`, scope, hex)).toThrow('media_not_owned');
  });
});

describe('loop', () => {
  it('runs one job at a time, heartbeats, and drains with --once', async () => {
    let active = 0; let maxActive = 0;
    const jobs = [job({ id: 'a' }), job({ id: 'b' })];
    const queue: WorkerQueue = {
      ...memoryRows(),
      claim: vi.fn(async () => jobs.shift() ?? null),
      complete: vi.fn().mockResolvedValue(true),
      fail: vi.fn().mockResolvedValue('error'),
      heartbeat: vi.fn().mockResolvedValue(undefined),
      download: vi.fn(),
    };
    const run = vi.fn(async () => { active++; maxActive = Math.max(maxActive, active); await new Promise((r) => setTimeout(r, 10)); active--; return { questions: [{ id: 'a', question: 'q' }] }; });
    const loop = startLoop({ queue, log: silentLog, concurrency: 1, pollMs: 10, staleAfterSeconds: 60, graceMs: 100, version: 't', once: true, deps: { run, mode: 'mock', model: null, maxImageBytes: 1000, log: silentLog } });
    await loop.done;
    expect(queue.complete).toHaveBeenCalledTimes(2);
    expect(maxActive).toBe(1);
    expect(queue.heartbeat).toHaveBeenCalled();
  });

  it('stops claiming on shutdown and aborts a job that overruns the grace period', async () => {
    const queue: WorkerQueue = {
      ...memoryRows(),
      claim: vi.fn().mockResolvedValueOnce(job({ id: 'slow' })).mockResolvedValue(null),
      complete: vi.fn().mockResolvedValue(true), fail: vi.fn().mockResolvedValue('queued'),
      heartbeat: vi.fn().mockResolvedValue(undefined), download: vi.fn(),
    };
    const { JobError } = await import('../src/errors.ts');
    const run = vi.fn((_k, _l, _i, _img, signal?: AbortSignal) => new Promise((_, rej) => signal?.addEventListener('abort', () => rej(new JobError('worker_shutdown')))));
    const loop = startLoop({ queue, log: silentLog, concurrency: 1, pollMs: 5, staleAfterSeconds: 60, graceMs: 20, version: 't', deps: { run: run as never, mode: 'claude', model: 'sonnet', maxImageBytes: 1000, log: silentLog } });
    await new Promise((r) => setTimeout(r, 30));
    loop.stop();
    await loop.done;
    expect(queue.fail).toHaveBeenCalledWith('slow', 'worker_shutdown', 0);
  });
});
