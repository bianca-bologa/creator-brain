/* Reels end to end on real Postgres (PGlite with the migrations and RLS), through supabase-js and the fake PostgREST:
   a project with no onboarding and no strategy, a new reel, its first hooks and descriptions, "Generate more",
   regenerating one item, editing, saving, the Saved counts, owner isolation, and delete. The worker is played with its
   own input builder, mock and checks (worker/src), as the service role; the job's input column stays empty. */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthedContext } from '@/server/auth/session';
import { RepoError } from '@/server/repositories/errors';
import { createProject } from '@/server/repositories/projects';
import { createReel, deleteReel, editReelItem, generateReelItems, loadReel, loadReelList, patchReel, regenerateReelItem } from '@/server/services/reels';
import type { Database } from '@/types/db';
import { checkResult } from '../../../../worker/src/checks.ts';
import { INPUT_SCHEMAS, stripRoDiacriticsDeep, type JobKind } from '../../../../worker/src/contract.ts';
import { mockResult } from '../../../../worker/src/mock.ts';
import { createFakeSupabase, fakeToken } from '../../support/fakeSupabase';
import { workerInputs } from '../../support/workerInput';

const A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };
const B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' };
const SERVICE = 'sb_secret_test_only_000000000000';
const PUBLISHABLE = 'sb_publishable_test_only_0000';

let server: Server;
let fake: Awaited<ReturnType<typeof createFakeSupabase>>;
let url: string;
let ctxA: AuthedContext, ctxB: AuthedContext, worker: SupabaseClient;
let projectId: string;

beforeAll(async () => {
  fake = await createFakeSupabase({ users: [A, B], serviceKey: SERVICE });
  server = await fake.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
  const client = (u: typeof A) => createClient<Database>(url, PUBLISHABLE, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${fakeToken(u)}` } },
  });
  ctxA = { db: client(A), user: A };
  ctxB = { db: client(B), user: B };
  worker = createClient(url, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  /* A bare project: no onboarding answers, no strategy, no looks, no photos. */
  projectId = (await createProject(ctxA.db, A.id, { name: 'Cont nou' })).id;
});
afterAll(async () => { server?.close(); await fake?.close(); });

type Claimed = { id: string; kind: JobKind; lang: 'ro' | 'en'; input: unknown; user_id: string; project_id: string; content_project_id: string | null; reel_id: string | null; reel_item_id: string | null };

/** Plays the worker in mock mode with its real pieces: claim, build the input from the owner's rows, mock, check, complete. */
async function workerRuns(): Promise<Claimed> {
  const { data, error } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
  if (error) throw new Error(error.message);
  const job = (data as Claimed[])[0]!;
  expect(job.input).toEqual({});
  const built = await workerInputs(url, SERVICE)(job);
  const input = INPUT_SCHEMAS[job.kind].parse(built.input);
  let result = checkResult(job.kind, input, mockResult(job.kind, input, job.lang));
  if (job.lang === 'ro') result = stripRoDiacriticsDeep(result);
  const done = await worker.rpc('complete_ai_job', { p_id: job.id, p_worker: 'test-mac', p_result: { mode: 'mock', model: null, lang: job.lang, data: result } });
  expect(done.data).toBe(true);
  return job;
}

describe('reels flow', () => {
  let reelId: string;

  it('creates a reel in a project without onboarding or strategy, and queues hooks then descriptions', async () => {
    await expect(createReel(ctxA, projectId, { topic: '' }, 'ro')).rejects.toThrow();
    await expect(createReel(ctxA, projectId, { topic: 'x', tones: ['evil'] }, 'ro')).rejects.toThrow();
    await expect(createReel(ctxB, projectId, { topic: 'Intrus' }, 'ro')).rejects.toMatchObject({ code: 'not_found' });
    const { reel, queued } = await createReel(ctxA, projectId, {
      topic: 'Inot la 6 dimineata cand n-ai chef', videoNotes: 'Intru in apa rece si tip.', tones: ['funny', 'funny', 'direct'], goal: 'follow',
    }, 'ro');
    reelId = reel.id;
    expect(queued).toBe(true);
    expect(reel).toMatchObject({ lang: 'ro', status: 'draft', tones: ['funny', 'direct'], goal: 'follow', audience: '' });
    const st = await loadReel(ctxA, reelId);
    expect(st.items).toEqual([]);
    expect(st.jobs.hooks?.status).toBe('queued');
    expect(st.jobs.descriptions?.status).toBe('queued');
    expect(st.strategyApproved).toBe(false);
    expect((await loadReelList(ctxA, projectId))[0]).toMatchObject({ id: reelId, status: 'generating', hooks: 0 });
  });

  it('applies the finished jobs once when the reel is loaded', async () => {
    const h = await workerRuns();
    expect(h).toMatchObject({ kind: 'reel_hooks', reel_id: reelId, reel_item_id: null });
    await workerRuns();
    const st = await loadReel(ctxA, reelId);
    const hooks = st.items.filter((i) => i.kind === 'hook');
    const descs = st.items.filter((i) => i.kind === 'description');
    expect(hooks).toHaveLength(5);
    expect(descs).toHaveLength(3);
    expect(descs[0]!.cta).toBe('Urmareste-ma pentru partea a doua.');
    expect(descs[0]!.hashtags).toMatch(/^#/);
    expect(st.reel.status).toBe('ready');
    expect(st.jobs).toEqual({ hooks: null, descriptions: null });
    const again = await loadReel(ctxA, reelId);
    expect(again.items).toHaveLength(8);
    expect((await loadReelList(ctxA, projectId))[0]).toMatchObject({ status: 'ready', hooks: 5, descriptions: 3, saved: 0 });
  });

  it('"Generate more" appends new hooks, never repeats, and reuses a batch that is still waiting', async () => {
    const before = (await loadReel(ctxA, reelId)).items.filter((i) => i.kind === 'hook').map((i) => i.text);
    const j1 = await generateReelItems(ctxA, reelId, { kind: 'hooks' });
    const j2 = await generateReelItems(ctxA, reelId, { kind: 'hooks' });
    expect(j2.id).toBe(j1.id);
    await expect(generateReelItems(ctxA, reelId, { kind: 'trailers' })).rejects.toThrow();
    await workerRuns();
    const hooks = (await loadReel(ctxA, reelId)).items.filter((i) => i.kind === 'hook');
    expect(hooks).toHaveLength(10);
    expect(hooks.slice(0, 5).map((h) => h.text)).toEqual(before);
    expect(new Set(hooks.map((h) => h.text.toLowerCase())).size).toBe(10);
  });

  it('regenerates one item only: a new alternative replaces it, the others stay', async () => {
    const st = await loadReel(ctxA, reelId);
    const target = st.items.find((i) => i.kind === 'hook' && i.position === 1)!;
    const others = st.items.filter((i) => i.id !== target.id).map((i) => [i.id, i.text]);
    const job = await regenerateReelItem(ctxA, reelId, target.id);
    expect((await regenerateReelItem(ctxA, reelId, target.id)).id).toBe(job.id);
    const mid = await loadReel(ctxA, reelId);
    expect(mid.itemJobs[target.id]?.id).toBe(job.id);
    const claimed = await workerRuns();
    expect(claimed.reel_item_id).toBe(target.id);
    const after = await loadReel(ctxA, reelId);
    const t2 = after.items.find((i) => i.id === target.id)!;
    expect(t2.text).not.toBe(target.text);
    expect(t2.aiJobId).toBe(job.id);
    expect(t2.position).toBe(1);
    expect(after.items.filter((i) => i.id !== target.id).map((i) => [i.id, i.text])).toEqual(others);
    expect(after.itemJobs).toEqual({});
  });

  it('edits and saves items individually; hooks stay one line; an edit never touches another item', async () => {
    const st = await loadReel(ctxA, reelId);
    const hook = st.items.find((i) => i.kind === 'hook')!;
    const desc = st.items.find((i) => i.kind === 'description')!;
    const e = await editReelItem(ctxA, reelId, hook.id, { text: 'Apa la 14 grade.\nSi eu.', spoken: 'Nu glumesc' });
    expect(e).toMatchObject({ text: 'Apa la 14 grade. Si eu.', spoken: 'Nu glumesc', source: 'edited' });
    await expect(editReelItem(ctxA, reelId, hook.id, { cta: 'nu' })).rejects.toMatchObject({ code: 'conflict' });
    await expect(editReelItem(ctxA, reelId, hook.id, { text: 'x'.repeat(301) })).rejects.toMatchObject({ code: 'conflict' });
    await expect(editReelItem(ctxA, reelId, hook.id, { text: '   ' })).rejects.toThrow();
    await expect(editReelItem(ctxA, reelId, hook.id, {})).rejects.toThrow();
    const d = await editReelItem(ctxA, reelId, desc.id, { hashtags: 'inot, #dimineata  apa', cta: 'Salveaza-l.' });
    expect(d).toMatchObject({ hashtags: '#inot #dimineata #apa', cta: 'Salveaza-l.' });
    const s = await editReelItem(ctxA, reelId, desc.id, { saved: true });
    expect(s.saved).toBe(true);
    await editReelItem(ctxA, reelId, hook.id, { saved: true });
    const list = await loadReelList(ctxA, projectId);
    expect(list[0]!.saved).toBe(2);
    const after = await loadReel(ctxA, reelId);
    expect(after.items.filter((i) => i.id !== hook.id && i.id !== desc.id).every((i) => !i.saved && i.source === 'ai')).toBe(true);
  });

  it('a newer descriptions batch sees the saved hooks; brief edits are used next time', async () => {
    await patchReel(ctxA, reelId, { audience: 'mame ocupate', goal: 'save' });
    await expect(patchReel(ctxA, reelId, { topic: '' })).rejects.toThrow();
    await generateReelItems(ctxA, reelId, { kind: 'descriptions' });
    const { data } = await worker.from('ai_jobs').select('*').eq('status', 'queued').limit(1);
    const built = await workerInputs(url, SERVICE)((data as Claimed[])[0]!);
    const input = INPUT_SCHEMAS.reel_descriptions.parse(built.input);
    expect(input.hooks).toEqual(['Apa la 14 grade. Si eu.']);
    expect(input.reel).toMatchObject({ audience: 'mame ocupate', goal: 'save' });
    expect(input.avoid).toHaveLength(3);
    await workerRuns();
    const descs = (await loadReel(ctxA, reelId)).items.filter((i) => i.kind === 'description');
    expect(descs).toHaveLength(6);
    expect(descs[5]!.cta).toBe('Salveaza reel-ul ca sa-l ai cand iti trebuie.');
  });

  it('keeps another user out of everything', async () => {
    const st = await loadReel(ctxA, reelId);
    const it1 = st.items[0]!;
    await expect(loadReel(ctxB, reelId)).rejects.toMatchObject({ code: 'not_found' });
    await expect(generateReelItems(ctxB, reelId, { kind: 'hooks' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(regenerateReelItem(ctxB, reelId, it1.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(editReelItem(ctxB, reelId, it1.id, { saved: false })).rejects.toMatchObject({ code: 'not_found' });
    await expect(patchReel(ctxB, reelId, { topic: 'pwned' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(deleteReel(ctxB, reelId)).rejects.toMatchObject({ code: 'not_found' });
    expect(await loadReelList(ctxB, projectId)).toEqual([]);
    await expect(loadReel(ctxA, 'not-a-uuid')).rejects.toBeInstanceOf(RepoError);
  });

  it('a failed job is shown until retried; deleting the reel removes it with its items', async () => {
    await generateReelItems(ctxA, reelId, { kind: 'hooks' });
    const { data } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
    await worker.rpc('fail_ai_job', { p_id: (data as { id: string }[])[0]!.id, p_worker: 'test-mac', p_error: 'invalid_output', p_retry_after_seconds: null });
    const st = await loadReel(ctxA, reelId);
    expect(st.jobs.hooks?.status).toBe('error');
    const retry = await generateReelItems(ctxA, reelId, { kind: 'hooks' });
    expect(retry.status).toBe('queued');
    await deleteReel(ctxA, reelId);
    await expect(loadReel(ctxA, reelId)).rejects.toMatchObject({ code: 'not_found' });
    const left = await worker.from('reel_items').select('id').eq('reel_id', reelId);
    expect(left.data).toEqual([]);
  });
});
