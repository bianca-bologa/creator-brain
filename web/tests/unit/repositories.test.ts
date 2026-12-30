import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { createProject, deleteProject, getProject, listProjects, updateProject } from '@/server/repositories/projects';
import { enqueueAiJob, getAiJob, getWorkerStatus, toView } from '@/server/repositories/aiJobs';
import { RepoError } from '@/server/repositories/errors';
import { mockDb, opsOf } from './supabaseMock';

const U = '11111111-1111-4111-8111-111111111111';
const P = '33333333-3333-4333-8333-333333333333';
const ok = (data: unknown) => ({ data, error: null });

describe('projects repository', () => {
  it('lists only the caller\'s projects (explicit user filter on top of RLS)', async () => {
    const { db, calls } = mockDb({ projects: ok([{ id: P, name: 'A' }]) });
    expect(await listProjects(db, U)).toEqual([{ id: P, name: 'A' }]);
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U]]);
  });

  it('validates before writing and sets the owner', async () => {
    const { db, calls } = mockDb({ projects: ok({ id: P }) });
    await createProject(db, U, { name: '  IG  ', platform: 'tiktok' });
    expect(opsOf(calls[0], 'insert')[0]?.[0]).toEqual({ user_id: U, name: 'IG', creator_name: '', platform: 'tiktok', lang: 'ro' });
    await expect(createProject(db, U, { name: '' })).rejects.toBeInstanceOf(ZodError);
    expect(calls).toHaveLength(1);
  });

  it('maps a missing row to not_found and rejects bad ids without a query', async () => {
    const { db, calls } = mockDb({ projects: ok(null) });
    await expect(getProject(db, U, P)).rejects.toMatchObject({ code: 'not_found' });
    await expect(getProject(db, U, 'not-a-uuid')).rejects.toBeInstanceOf(RepoError);
    expect(calls).toHaveLength(1);
  });

  it('maps only allowed fields to columns on update', async () => {
    const { db, calls } = mockDb({ projects: ok({ id: P }) });
    await updateProject(db, U, P, { name: 'New', followers: '12', onboardingStep: 2 });
    expect(opsOf(calls[0], 'update')[0]?.[0]).toEqual({ name: 'New', followers: 12, onboarding_step: 2 });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['id', P]]);
    await expect(updateProject(db, U, P, { user_id: 'evil' })).rejects.toBeInstanceOf(ZodError);
  });

  it('reports not_found when deleting a project the user does not own', async () => {
    const { db } = mockDb({ projects: ok([]) });
    await expect(deleteProject(db, U, P)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('turns database errors into RepoError without leaking them', async () => {
    const { db } = mockDb({ projects: { data: null, error: { code: '42P01', message: 'relation does not exist' } } });
    await expect(listProjects(db, U)).rejects.toMatchObject({ code: 'db' });
  });
});

describe('ai jobs repository', () => {
  it('enqueues a kind and ids only; an input is refused, never stored', async () => {
    const row = { id: P, kind: 'followups', status: 'queued', lang: 'ro', created_at: 'now', finished_at: null, attempts: 0, error: null, result: null };
    const { db, calls } = mockDb({ ai_jobs: ok(row) });
    const job = await enqueueAiJob(db, U, { kind: 'followups', projectId: P, lang: 'ro' });
    expect(job.status).toBe('queued');
    const inserted = opsOf(calls[0], 'insert')[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(inserted).sort()).toEqual(['content_project_id', 'kind', 'lang', 'project_id']);
    await expect(enqueueAiJob(db, U, { kind: 'image_analysis', projectId: P, contentProjectId: P, lang: 'ro', input: { media: [{ storagePath: 'x' }] } })).rejects.toBeInstanceOf(ZodError);
    await expect(enqueueAiJob(db, U, { kind: 'hack', projectId: P, lang: 'ro' })).rejects.toBeInstanceOf(ZodError);
    await expect(enqueueAiJob(db, U, { kind: 'angles', projectId: '../x', lang: 'ro' })).rejects.toBeInstanceOf(ZodError);
    expect(calls).toHaveLength(1);
  });

  it('maps the per-user queue caps to a limit error', async () => {
    const { db } = mockDb({ ai_jobs: { data: null, error: { code: '53400' } } });
    await expect(enqueueAiJob(db, U, { kind: 'followups', projectId: P, lang: 'ro' })).rejects.toMatchObject({ code: 'limit' });
  });

  it('reads the story an angles result was written for from the worker\'s envelope', () => {
    const base = { id: P, kind: 'angles' as const, lang: 'ro' as const, created_at: 'now', finished_at: 'now', attempts: 1, error: null, status: 'done' as const };
    const angle = { id: 'a', name: 'n', approach: 'humour', objective: 'trust', line: 'l', why: 'w', weak: false, better: '', betterId: '', repeat: '' };
    const data = { angles: [angle, { ...angle, id: 'b' }, { ...angle, id: 'c' }, { ...angle, id: 'd' }] };
    expect(toView({ ...base, result: { mode: 'mock', model: null, lang: 'ro', data, basis: { story: 'Azi.' } } }).result?.basis).toEqual({ story: 'Azi.' });
    expect(toView({ ...base, result: { mode: 'mock', model: null, lang: 'ro', data } }).result?.basis).toBeUndefined();
  });

  it('only exposes results that match the contract', () => {
    const base = { id: P, kind: 'followups' as const, lang: 'ro' as const, created_at: 'now', finished_at: 'now', attempts: 1, error: null };
    const good = toView({ ...base, status: 'done', result: { mode: 'mock', model: null, lang: 'ro', data: { questions: [{ id: 'a', question: 'Ce nu vrei sa arati?' }] } } });
    expect(good.status).toBe('done');
    expect(good.result?.mode).toBe('mock');
    const bad = toView({ ...base, status: 'done', result: { mode: 'mock', model: null, lang: 'ro', data: { questions: 'nope' } } });
    expect(bad).toMatchObject({ status: 'error', error: 'invalid_result', result: null });
  });

  it('reads one job scoped to the user', async () => {
    const { db, calls } = mockDb({ ai_jobs: ok(null) });
    await expect(getAiJob(db, U, P)).rejects.toMatchObject({ code: 'not_found' });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['id', P]]);
  });

  it('treats a worker silent for over two minutes as offline', async () => {
    const now = new Date('2026-12-30T12:00:00Z');
    expect(await getWorkerStatus(mockDb({ ai_workers: ok([{ last_seen_at: '2026-12-30T11:59:00Z' }]) }).db, now)).toEqual({ online: true, lastSeenAt: '2026-12-30T11:59:00Z' });
    expect((await getWorkerStatus(mockDb({ ai_workers: ok([{ last_seen_at: '2026-12-30T11:50:00Z' }]) }).db, now)).online).toBe(false);
    expect(await getWorkerStatus(mockDb({ ai_workers: ok([]) }).db, now)).toEqual({ online: false, lastSeenAt: null });
  });
});

describe('strategies repository (step 2)', () => {
  const S = '44444444-4444-4444-8444-444444444444';
  const row = { id: S, version: 1, status: 'draft', sections: { tone: { body: 't' } }, lang: 'ro', source: 'mock', model: null, ai_job_id: null, approved_at: null, updated_at: 'u' };
  it('lists a project\'s versions for the caller only, newest first', async () => {
    const { listStrategies } = await import('@/server/repositories/strategies');
    const { db, calls } = mockDb({ strategies: ok([row]) });
    const [v] = await listStrategies(db, U, P);
    expect(v?.doc.tone.body).toBe('t');
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['project_id', P]]);
    expect(opsOf(calls[0], 'order')).toEqual([['version', { ascending: false }]]);
  });
  it('only ever rewrites drafts, and validates the document first', async () => {
    const { updateDraft } = await import('@/server/repositories/strategies');
    const { parseDoc } = await import('@/lib/strategy');
    const { db, calls } = mockDb({ strategies: ok(null) });
    await expect(updateDraft(db, U, S, { doc: parseDoc({}), lang: 'ro', source: 'edited' })).rejects.toMatchObject({ code: 'not_found' });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['id', S], ['status', 'draft']]);
    const bad = { ...parseDoc({}), tone: { body: 'x'.repeat(5000), said: '', hypothesis: '' } };
    await expect(updateDraft(db, U, S, { doc: bad, lang: 'ro', source: 'edited' })).rejects.toBeInstanceOf(ZodError);
    expect(calls).toHaveLength(1);
  });
  it('approves through the approve_strategy function and maps "not found"', async () => {
    const { approveStrategyVersion } = await import('@/server/repositories/strategies');
    const { db, calls } = mockDb({ 'rpc:approve_strategy': [{ data: { ...row, status: 'approved' }, error: null }, { data: null, error: { code: 'P0002' } }] });
    expect((await approveStrategyVersion(db, U, S)).status).toBe('approved');
    expect(calls[0]?.ops[0]).toEqual(['rpc', { p_strategy_id: S }]);
    await expect(approveStrategyVersion(db, U, S)).rejects.toMatchObject({ code: 'not_found' });
    await expect(approveStrategyVersion(db, U, 'nope')).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('step 2 project and job queries', () => {
  it('finds the latest job of a kind for the caller\'s project', async () => {
    const { latestAiJob } = await import('@/server/repositories/aiJobs');
    const { db, calls } = mockDb({ ai_jobs: ok([]) });
    expect(await latestAiJob(db, U, P, 'strategy')).toBeNull();
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['project_id', P], ['kind', 'strategy']]);
    await expect(latestAiJob(db, U, P, 'evil' as never)).rejects.toBeInstanceOf(ZodError);
  });
  it('finds an unfinished project to resume', async () => {
    const { findUnfinishedProject } = await import('@/server/repositories/projects');
    const { db, calls } = mockDb({ projects: ok([{ id: P, onboarding_step: 3, onboarded: false }]) });
    expect(await findUnfinishedProject(db, U)).toEqual({ id: P, onboarding_step: 3, onboarded: false });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['onboarded', false]]);
  });
  it('saves follow-up answers only for stored questions', async () => {
    const { saveFollowupAnswers } = await import('@/server/repositories/projects');
    const stored = { id: P, followups: [{ id: 'refuse', question: 'Q', answer: '', skipped: false }] };
    const { db, calls } = mockDb({ projects: [ok(stored), ok({ ...stored, followups: [{ id: 'refuse', question: 'Q', answer: 'A', skipped: false }] })] });
    await saveFollowupAnswers(db, U, P, { answers: { refuse: 'A', injected: 'x' } });
    expect(opsOf(calls[1], 'update')[0]?.[0]).toEqual({ followups: [{ id: 'refuse', question: 'Q', answer: 'A', skipped: false }] });
    expect(opsOf(calls[1], 'eq')).toEqual([['user_id', U], ['id', P]]);
  });
});

describe('editor and export repository functions', () => {
  const C = '44444444-4444-4444-8444-444444444444';
  const S = '55555555-5555-4555-8555-555555555555';
  it('saves a slide style only after strict validation, filtered on user, post and slide', async () => {
    const { updateSlideStyle } = await import('@/server/repositories/content');
    const { db, calls } = mockDb({ slides: ok([{ id: S }]) });
    await updateSlideStyle(db, U, C, S, { headSize: 100, colorText: '#AABBCC' });
    expect(opsOf(calls[0], 'update')[0]?.[0]).toEqual({ style: { headSize: 100, colorText: '#aabbcc' } });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['content_project_id', C], ['id', S]]);
    await expect(updateSlideStyle(db, U, C, S, { evil: 1 } as never)).rejects.toBeInstanceOf(ZodError);
    expect(calls).toHaveLength(1);
    const none = mockDb({ slides: ok([]) });
    await expect(updateSlideStyle(none.db, U, C, S, {})).rejects.toMatchObject({ code: 'not_found' });
  });
  it('marks a post exported with a timestamp, filtered on the user', async () => {
    const { markExported } = await import('@/server/repositories/content');
    const at = new Date('2027-01-02T08:00:00Z');
    const row = { id: C, project_id: P, title: '', format: 'ig-carousel', status: 'exported', story: {}, angles: [], chosen_angle: null, look_id: null, hashtags: '', keywords: '', lang: 'ro', generated_at: null, exported_at: at.toISOString(), created_at: '', updated_at: '' };
    const { db, calls } = mockDb({ content_projects: ok(row) });
    const v = await markExported(db, U, C, at);
    expect(v).toMatchObject({ status: 'exported', exportedAt: at.toISOString() });
    expect(opsOf(calls[0], 'update')[0]?.[0]).toEqual({ status: 'exported', exported_at: at.toISOString() });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['id', C]]);
    await expect(markExported(db, U, 'nope')).rejects.toMatchObject({ code: 'not_found' });
  });
});
