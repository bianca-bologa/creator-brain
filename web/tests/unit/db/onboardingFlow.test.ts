/* Onboarding and the strategy approval flow end to end on real Postgres (PGlite with the migrations and RLS),
   through the real supabase-js client and the fake PostgREST in tests/support. The worker is played by the
   service role calling the same claim/complete functions the real worker uses. */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STRATEGY_SECTIONS } from '@/shared/ai/schemas';
import type { AuthedContext } from '@/server/auth/session';
import { saveFollowupAnswers, getProject } from '@/server/repositories/projects';
import { listStrategies, approveStrategyVersion } from '@/server/repositories/strategies';
import { loadFollowups, requestFollowups, saveDraft, submitStep } from '@/server/services/onboarding';
import { approveDraft, editSection, generateStrategy, loadStrategy } from '@/server/services/strategy';
import type { Database } from '@/types/db';
import { createFakeSupabase, fakeToken } from '../../support/fakeSupabase';
import { workerInputs } from '../../support/workerInput';

const A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };
const B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' };
const SERVICE = 'sb_secret_test_only_000000000000';
const NOW = new Date('2026-12-30T12:00:00Z');

let server: Server;
let fake: Awaited<ReturnType<typeof createFakeSupabase>>;
let url: string;
const client = (key: string, token?: string) => createClient<Database>(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
});
let ctxA: AuthedContext, ctxB: AuthedContext, worker: SupabaseClient;
let buildInput: ReturnType<typeof workerInputs>;

/* One server render as Next.js runs it: identical GET requests are memoized, so a re-read after a write would see
   the first answer unless the query differs. */
const renderCtx = (): AuthedContext => {
  const memo = new Map<string, Promise<Response>>();
  const memoFetch: typeof fetch = (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method !== 'GET') return fetch(input, init);
    const key = String(input instanceof Request ? input.url : input);
    if (!memo.has(key)) memo.set(key, fetch(input, init));
    return memo.get(key)!.then((r) => r.clone());
  };
  return { db: createClient<Database>(url, 'sb_publishable_test_only_0000', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${fakeToken(A)}` }, fetch: memoFetch },
  }), user: A };
};

beforeAll(async () => {
  fake = await createFakeSupabase({ users: [A, B], serviceKey: SERVICE });
  server = await fake.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ctxA = { db: client('sb_publishable_test_only_0000', fakeToken(A)), user: A };
  ctxB = { db: client('sb_publishable_test_only_0000', fakeToken(B)), user: B };
  worker = createClient(url, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  buildInput = workerInputs(url, SERVICE);
});
afterAll(async () => { server?.close(); await fake?.close(); });

type Claimed = Parameters<typeof buildInput>[0] & { id: string; lang: 'ro' | 'en'; input: unknown };
/** Plays the worker: claims the next job, builds its input as the worker does, completes it with `data` (mock envelope). */
async function workerCompletes(data: (input: Record<string, unknown>) => Record<string, unknown>) {
  const { data: claimed, error } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
  expect(error).toBeNull();
  const job = (claimed as Claimed[])[0]!;
  expect(job.input).toEqual({}); // the app enqueues ids only
  const input = (await buildInput(job)).input as Record<string, unknown>;
  const done = await worker.rpc('complete_ai_job', { p_id: job.id, p_worker: 'test-mac', p_result: { mode: 'mock', model: null, lang: job.lang, data: data(input) } });
  expect(done.data).toBe(true);
  return { ...job, input };
}
async function workerFails(code: string) {
  const { data: claimed } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
  const job = (claimed as { id: string }[])[0]!;
  await worker.rpc('fail_ai_job', { p_id: job.id, p_worker: 'test-mac', p_error: code, p_retry_after_seconds: null });
}

const strategyResult = (positioning: string) => ({
  sections: Object.fromEntries(STRATEGY_SECTIONS.map((k) => [k, { body: k === 'positioning' ? positioning : `Text ${k}`, said: k === 'audience' ? 'Mame 28-42' : '', hypothesis: k === 'personas' ? 'Ipoteza' : '' }])),
  pillars: [{ name: 'Sport', share: 50, why: 'w', series: 's', ideas: ['i'] }, { name: 'Familie', share: 30, why: 'w', series: 's', ideas: ['i'] }],
});

let projectId: string;

describe('onboarding steps 1-5', () => {
  it('autosave creates the project only once a name is typed, then updates it', async () => {
    expect(await saveDraft(ctxA, null, 1, { 'info.name': '  ', 'info.creator': 'Ilinca' }, 'ro', NOW)).toEqual({ projectId: null, saved: false });
    const r = await saveDraft(ctxA, null, 1, { 'info.name': 'Ilinca IG', 'info.creator': '', 'info.followers': 'abc', 'info.platform': 'tiktok' }, 'ro', NOW);
    expect(r.saved).toBe(true);
    projectId = r.projectId!;
    const p = await getProject(ctxA.db, A.id, projectId);
    expect(p).toMatchObject({ name: 'Ilinca IG', platform: 'tiktok', followers: null, onboarding_step: 1, onboarded: false });
    await saveDraft(ctxA, projectId, 1, { 'info.name': 'Ilinca Pavel Instagram', 'info.creator': 'Ilinca Pavel', 'info.followers': '690', 'info.url': 'instagram.com/ilinca' }, 'ro', NOW);
    expect(await getProject(ctxA.db, A.id, projectId)).toMatchObject({ name: 'Ilinca Pavel Instagram', followers: 690, account_url: 'https://instagram.com/ilinca' });
  });

  it('Continue enforces the step rules and advances the resume point', async () => {
    const bad = await submitStep(ctxA, projectId, 1, { 'info.name': 'Ilinca Pavel Instagram', 'info.creator': '' }, 'ro', NOW);
    expect(bad).toMatchObject({ ok: false, errors: { 'info.creator': 'creator' } });
    const ok = await submitStep(ctxA, projectId, 1, { 'info.name': 'Ilinca Pavel Instagram', 'info.creator': 'Ilinca Pavel', 'info.followers': '690', 'info.platform': 'instagram', 'info.status': 'growing' }, 'ro', NOW);
    expect(ok).toEqual({ ok: true, projectId, next: `/onboarding/${projectId}/2` });
    await submitStep(ctxA, projectId, 2, { 'profile.enjoy': 'Imi place sa alerg si sa inot cu copiii' }, 'ro', NOW);
    await submitStep(ctxA, projectId, 3, { 'audience.ideal': 'Mame intre 28 si 42 de ani' }, 'ro', NOW);
    const target = await submitStep(ctxA, projectId, 4, { 'objectives.followerTarget': '500', 'objectives.followerDate': '2026-12-01' }, 'ro', NOW);
    expect(target).toMatchObject({ ok: false, errors: { 'objectives.followerTarget': 'target', 'objectives.followerDate': 'future' } });
    expect(await submitStep(ctxA, projectId, 4, { 'objectives.followerTarget': '50000', 'objectives.followerDate': '2028-12-31' }, 'ro', NOW)).toMatchObject({ ok: true });
    expect(await getProject(ctxA.db, A.id, projectId)).toMatchObject({ onboarding_step: 5, objectives: { followerTarget: '50000', followerDate: '2028-12-31' } });
  });

  it('another user can neither read nor save into the project', async () => {
    await expect(saveDraft(ctxB, projectId, 2, { 'profile.enjoy': 'pwned' }, 'ro', NOW)).rejects.toMatchObject({ code: 'not_found' });
    await expect(getProject(ctxB.db, B.id, projectId)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('step 5: AI follow-up questions', () => {
  it('enqueues once, applies the finished job once, keeps answers, and folds them into the profile', async () => {
    const job = await requestFollowups(ctxA, projectId, 'ro');
    expect(job.status).toBe('queued');
    expect((await requestFollowups(ctxA, projectId, 'ro')).id).toBe(job.id); // no duplicate while waiting
    expect((await loadFollowups(ctxA, projectId)).job?.id).toBe(job.id);
    const claimed = await workerCompletes(() => ({ questions: [{ id: 'refuse', question: 'Ce nu arati niciodata?' }, { id: 'style', question: 'Cum vorbesti?' }] }));
    expect(claimed.input).toMatchObject({ project: { info: { creatorName: 'Ilinca Pavel', followers: 690 }, profile: { enjoy: expect.stringContaining('alerg') } } });
    const s = await loadFollowups(ctxA, projectId);
    expect(s.job).toBeNull();
    expect(s.followups.map((q) => q.id)).toEqual(['refuse', 'style']);
    expect(s.project.followups_job_id).toBe(job.id);
    await saveFollowupAnswers(ctxA.db, A.id, projectId, { answers: { refuse: 'Fetele copiilor', bogus: 'x' }, skipped: ['style'] });
    const again = await loadFollowups(ctxA, projectId); // applying again must not wipe the answer
    expect(again.followups).toEqual([
      { id: 'refuse', question: 'Ce nu arati niciodata?', answer: 'Fetele copiilor', skipped: false },
      { id: 'style', question: 'Cum vorbesti?', answer: '', skipped: true },
    ]);
    const done = await submitStep(ctxA, projectId, 5, { extra: 'Pot posta 3-4 pe saptamana.' }, 'ro', NOW);
    expect(done).toEqual({ ok: true, projectId, next: `/onboarding/${projectId}/6` });
    expect(await getProject(ctxA.db, A.id, projectId)).toMatchObject({ onboarded: true, onboarding_step: 6, profile: { refuse: 'Fetele copiilor' } });
  });
});

describe('step 6: the strategy and its versions', () => {
  it('a failed job is shown with its error and a retry queues a new one', async () => {
    const job = await generateStrategy(ctxA, projectId, 'ro');
    expect(job.status).toBe('queued');
    await workerFails('timeout');
    const s = await loadStrategy(ctxA, projectId);
    expect(s.job).toMatchObject({ id: job.id, status: 'error' });
    expect(s.draft).toBeNull();
    const retry = await generateStrategy(ctxA, projectId, 'ro');
    expect(retry.id).not.toBe(job.id);
  });

  it('applies the finished job to a draft exactly once, with the creator data as input', async () => {
    const claimed = await workerCompletes(() => strategyResult('Ilinca e o mama care alearga.'));
    expect(claimed.input).toMatchObject({ today: String(claimed.created_at).slice(0, 10), project: { profile: { refuse: 'Fetele copiilor' }, followupAnswers: [{ question: 'Ce nu arati niciodata?', answer: 'Fetele copiilor' }] } });
    /* Two renders at once (a refresh racing a prefetch): one writes, the other loses the race; both show the draft,
       even though each render memoizes its GET requests. */
    const [r1, r2] = await Promise.all([loadStrategy(renderCtx(), projectId), loadStrategy(renderCtx(), projectId)]);
    expect(r1.draft?.aiJobId).toBe(claimed.id);
    expect(r2.draft?.aiJobId).toBe(claimed.id);
    const s = await loadStrategy(ctxA, projectId);
    expect(s.job).toBeNull();
    expect(s.approved).toBeNull();
    expect(s.draft).toMatchObject({ version: 1, status: 'draft', source: 'mock', lang: 'ro', aiJobId: claimed.id });
    expect(s.draft!.doc.positioning.body).toBe('Ilinca e o mama care alearga.');
    expect(s.draft!.doc.pillars.pillars.map((p) => p.share)).toEqual([63, 37]); // normalised to 100
    await loadStrategy(ctxA, projectId);
    expect(await listStrategies(ctxA.db, A.id, projectId)).toHaveLength(1);
  });

  it('edits a section, refuses a stale approval, then approves v1', async () => {
    const before = (await loadStrategy(ctxA, projectId)).draft!;
    await editSection(ctxA, projectId, { section: 'tone', body: 'Vorbesc ca o prietena.' });
    await expect(approveDraft(ctxA, projectId, before.id, before.updatedAt)).rejects.toMatchObject({ code: 'conflict' });
    await expect(editSection(ctxA, projectId, { section: 'nope', body: 'x' })).rejects.toThrow();
    const draft = (await loadStrategy(ctxA, projectId)).draft!;
    expect(draft.doc.tone.body).toBe('Vorbesc ca o prietena.');
    expect(draft.source).toBe('edited');
    const v1 = await approveDraft(ctxA, projectId, draft.id, draft.updatedAt);
    expect(v1).toMatchObject({ version: 1, status: 'approved' });
    const s = await loadStrategy(ctxA, projectId);
    expect(s.draft).toBeNull();
    expect(s.history).toEqual([expect.objectContaining({ version: 1, status: 'approved', changes: 'first' })]);
  });

  it('another user cannot see or approve the strategy', async () => {
    expect(await listStrategies(ctxB.db, B.id, projectId)).toEqual([]);
    const v1 = (await listStrategies(ctxA.db, A.id, projectId))[0]!;
    await expect(approveStrategyVersion(ctxB.db, B.id, v1.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(approveDraft(ctxB, projectId, v1.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('editing the approved strategy starts draft v2; a regeneration replaces it; approving archives v1', async () => {
    await editSection(ctxA, projectId, { section: 'frequency', body: '3 postari pe saptamana.' });
    let s = await loadStrategy(ctxA, projectId);
    expect(s.draft).toMatchObject({ version: 2, source: 'edited' });
    expect(s.approved).toMatchObject({ version: 1 });
    await generateStrategy(ctxA, projectId, 'ro');
    await workerCompletes(() => strategyResult('Pozitionare noua.'));
    s = await loadStrategy(ctxA, projectId);
    expect(s.draft).toMatchObject({ version: 2, source: 'mock' });
    expect(s.draft!.doc.positioning.body).toBe('Pozitionare noua.');
    await approveDraft(ctxA, projectId, s.draft!.id, s.draft!.updatedAt);
    s = await loadStrategy(ctxA, projectId);
    expect(s.approved).toMatchObject({ version: 2 });
    expect(s.history.map((h) => [h.version, h.status])).toEqual([[2, 'approved'], [1, 'archived']]);
    expect(s.history[0]!.changes).toEqual(expect.arrayContaining(['positioning']));
    expect(s.history[0]!.changes).not.toContain('pillars');
    const rows = await listStrategies(ctxA.db, A.id, projectId);
    expect(rows.filter((r) => r.status === 'approved')).toHaveLength(1);
  });
});

describe('new columns keep owner scoping', () => {
  it('a strategy or project cannot reference another user\'s AI job', async () => {
    const bJob = await fake.db.query<{ id: string }>(`select id from ai_jobs where user_id = $1 and kind = 'followups' limit 1`, [A.id]);
    const jobOfA = bJob.rows[0]!.id;
    const bProject = (await ctxB.db.from('projects').insert({ name: 'B' }).select('id').single()).data!.id;
    const asB = await ctxB.db.from('strategies').insert({ project_id: bProject, version: 1, ai_job_id: jobOfA });
    expect(asB.error?.code).toBe('23503');
    const upd = await ctxB.db.from('projects').update({ followups_job_id: jobOfA }).eq('id', bProject);
    expect(upd.error?.code).toBe('23503');
  });
  it('one strategy row per job', async () => {
    const row = (await ctxA.db.from('strategies').select('ai_job_id').eq('project_id', projectId).eq('status', 'approved').single()).data!;
    const dup = await ctxA.db.from('strategies').insert({ project_id: projectId, version: 99, ai_job_id: row.ai_job_id });
    expect(dup.error?.code).toBe('23505');
  });
});
