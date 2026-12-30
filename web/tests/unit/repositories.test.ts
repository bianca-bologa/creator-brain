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

const project = {
  info: { name: 'IG', creatorName: 'Ilinca', platform: 'instagram', followers: 690, country: 'RO', primaryLanguage: 'ro', accountStatus: 'growing' },
  profile: { enjoy: 'alerg' }, audience: {}, objectives: {}, extra: '',
};

describe('ai jobs repository', () => {
  it('validates the input against the shared contract before enqueueing', async () => {
    const row = { id: P, kind: 'followups', status: 'queued', lang: 'ro', created_at: 'now', finished_at: null, attempts: 0, error: null, result: null };
    const { db, calls } = mockDb({ ai_jobs: ok(row) });
    const job = await enqueueAiJob(db, U, { kind: 'followups', projectId: P, lang: 'ro', input: { project } });
    expect(job.status).toBe('queued');
    const inserted = opsOf(calls[0], 'insert')[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(inserted).sort()).toEqual(['content_project_id', 'input', 'kind', 'lang', 'project_id']);
    await expect(enqueueAiJob(db, U, { kind: 'followups', projectId: P, lang: 'ro', input: { project: { info: {} } } })).rejects.toBeInstanceOf(ZodError);
    await expect(enqueueAiJob(db, U, { kind: 'hack', projectId: P, lang: 'ro', input: {} })).rejects.toBeInstanceOf(ZodError);
  });

  it('maps the per-user queue cap to a limit error', async () => {
    const { db } = mockDb({ ai_jobs: { data: null, error: { code: '53400' } } });
    await expect(enqueueAiJob(db, U, { kind: 'followups', projectId: P, lang: 'ro', input: { project } })).rejects.toMatchObject({ code: 'limit' });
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
