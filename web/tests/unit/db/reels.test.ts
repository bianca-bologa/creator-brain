/* The reels migration on real Postgres (PGlite) with the Supabase stand-in: owner-only RLS, composite foreign keys
   (no reel in another user's project, no item in another user's reel, no reel job for another project's reel), caps,
   the reel job insert policy (ids only, input must stay empty), and apply_reel_job (owner only, idempotent, dedupes,
   stops at the cap, never applies an older job over a newer one). */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, freshDb } from './harness';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

let db: PGlite;
let projectA: string, projectA2: string, projectB: string;
let reelA: string, reelB: string;

const one = async <T>(q: PGlite, sql: string, params: unknown[] = []) => (await q.query<T>(sql, params)).rows[0] as T;
const newReel = (uid: string, project: string, topic = 'Inot la 6') =>
  as(db, uid, (q) => one<{ id: string }>(q, `insert into reels (project_id, topic, tones, goal) values ($1, $2, '{funny}', 'save') returning id`, [project, topic])).then((r) => r.id);
const item = (uid: string, reel: string, kind: string, text: string, extra = '') =>
  as(db, uid, (q) => one<{ id: string }>(q, `insert into reel_items (reel_id, kind, text${extra ? ', cta' : ''}) values ($1, $2, $3${extra ? ', $4' : ''}) returning id`, extra ? [reel, kind, text, extra] : [reel, kind, text])).then((r) => r.id);
const enqueue = (uid: string, kind: string, project: string, reel: string | null, target: string | null = null) =>
  as(db, uid, (q) => one<{ id: string }>(q, `insert into ai_jobs (kind, project_id, reel_id, reel_item_id) values ($1, $2, $3, $4) returning id`, [kind, project, reel, target])).then((r) => r.id);
/** Plays the worker: marks the job done with this data. */
const finish = (job: string, data: unknown, lang = 'ro') =>
  as(db, 'service', (q) => q.query(`update ai_jobs set status = 'done', result = $2 where id = $1`, [job, JSON.stringify({ mode: 'mock', model: null, lang, data })]));
const apply = (uid: string, reel: string, job: string) => as(db, uid, (q) => q.query(`select status from public.apply_reel_job($1, $2)`, [reel, job]));
const items = (reel: string, kind?: string) => as(db, A, (q) => q.query<{ id: string; text: string; position: number; ai_job_id: string | null; spoken: string; cta: string; hashtags: string; source: string }>(
  `select id, text, position, ai_job_id, spoken, cta, hashtags, source from reel_items where reel_id = $1 ${kind ? 'and kind = $2' : ''} order by kind, position`, kind ? [reel, kind] : [reel])).then((r) => r.rows);
const hooks = (...texts: string[]) => ({ hooks: texts.map((text) => ({ text, spoken: `zis ${text}`, type: 'story' })) });

beforeAll(async () => {
  db = await freshDb();
  await db.query(`insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')`, [A, B]);
  projectA = (await as(db, A, (q) => one<{ id: string }>(q, `insert into projects (name) values ('A') returning id`))).id;
  projectA2 = (await as(db, A, (q) => one<{ id: string }>(q, `insert into projects (name) values ('A2') returning id`))).id;
  projectB = (await as(db, B, (q) => one<{ id: string }>(q, `insert into projects (name) values ('B') returning id`))).id;
  reelA = await newReel(A, projectA);
  reelB = await newReel(B, projectB);
});
afterAll(async () => { await db.close(); });

describe('reels and reel_items: ownership', () => {
  it('needs no onboarding, strategy, look or photo: a topic in a project is enough', async () => {
    const r = await as(db, A, (q) => one<Record<string, unknown>>(q, `select user_id, status, lang, tones, goal from reels where id = $1`, [reelA]));
    expect(r).toEqual({ user_id: A, status: 'draft', lang: 'ro', tones: ['funny'], goal: 'save' });
  });

  it('hides other users\' reels and items, and refuses writes to them', async () => {
    const it1 = await item(A, reelA, 'hook', 'Al meu');
    await as(db, B, async (q) => {
      expect((await q.query(`select * from reels where id = $1`, [reelA])).rows).toEqual([]);
      expect((await q.query(`select * from reel_items where reel_id = $1`, [reelA])).rows).toEqual([]);
      expect((await q.query(`update reel_items set saved = true, text = 'pwned' where id = $1`, [it1])).affectedRows).toBe(0);
      expect((await q.query(`delete from reels where id = $1`, [reelA])).affectedRows).toBe(0);
    });
    expect((await items(reelA))[0]!.text).toBe('Al meu');
    await as(db, A, (q) => q.query(`delete from reel_items where reel_id = $1`, [reelA]));
  });

  it('refuses a reel in another user\'s project and an item in another user\'s reel (composite foreign keys)', async () => {
    await expect(newReel(B, projectA)).rejects.toThrow(/foreign key/);
    await expect(item(B, reelA, 'hook', 'x')).rejects.toThrow(/foreign key/);
    await expect(as(db, B, (q) => q.query(`insert into reels (user_id, project_id, topic) values ($1, $2, 't')`, [A, projectA]))).rejects.toThrow(/row-level security/);
  });

  it('gives anon nothing', async () => {
    await expect(as(db, null, (q) => q.query(`select * from reels`))).rejects.toThrow(/permission denied/);
    await expect(as(db, null, (q) => q.query(`select * from reel_items`))).rejects.toThrow(/permission denied/);
    await expect(as(db, null, (q) => q.query(`select public.apply_reel_job($1, $1)`, [reelA]))).rejects.toThrow(/permission denied/);
  });

  it('keeps a reel in its project and an item in its reel and kind; never changes the owner', async () => {
    await expect(as(db, A, (q) => q.query(`update reels set project_id = $1 where id = $2`, [projectA2, reelA]))).rejects.toThrow(/cannot move/);
    const other = await newReel(A, projectA, 'Alt reel');
    const h = await item(A, reelA, 'hook', 'Ramai aici');
    await expect(as(db, A, (q) => q.query(`update reel_items set reel_id = $1 where id = $2`, [other, h]))).rejects.toThrow(/cannot move/);
    await expect(as(db, A, (q) => q.query(`update reel_items set kind = 'description' where id = $1`, [h]))).rejects.toThrow(/cannot move/);
    await expect(as(db, A, (q) => q.query(`update reels set user_id = $1 where id = $2`, [B, reelA]))).rejects.toThrow(/user_id cannot be changed|row-level security/);
    await as(db, A, async (q) => { await q.query(`delete from reel_items where id = $1`, [h]); await q.query(`delete from reels where id = $1`, [other]); });
  });

  it('validates shape and length: topic required, known tones and goals, hooks short and without CTA', async () => {
    await expect(newReel(A, projectA, '')).rejects.toThrow(/check/);
    await expect(as(db, A, (q) => q.query(`insert into reels (project_id, topic, tones) values ($1, 't', '{evil}')`, [projectA]))).rejects.toThrow(/check/);
    await expect(as(db, A, (q) => q.query(`insert into reels (project_id, topic, goal) values ($1, 't', 'spam')`, [projectA]))).rejects.toThrow(/check/);
    await expect(item(A, reelA, 'hook', 'x'.repeat(301))).rejects.toThrow(/reel_items_shape/);
    await expect(item(A, reelA, 'hook', 'cu cta', 'Urmareste')).rejects.toThrow(/reel_items_shape/);
    await expect(item(A, reelA, 'description', 'x'.repeat(2201))).rejects.toThrow(/check/);
    await expect(item(A, reelA, 'trailer', 'x')).rejects.toThrow(/check/);
  });

  it('caps a reel at 30 items of each kind', async () => {
    const r = await newReel(A, projectA, 'Plin');
    await as(db, A, async (q) => { for (let i = 0; i < 30; i++) await q.query(`insert into reel_items (reel_id, kind, text, position) values ($1, 'hook', $2, $3)`, [r, `h${i}`, i]); });
    await expect(item(A, r, 'hook', 'al 31-lea')).rejects.toThrow(/too many items/);
    await expect(item(A, r, 'description', 'alt fel')).resolves.toBeTruthy();
    await as(db, A, (q) => q.query(`delete from reels where id = $1`, [r]));
  });
});

describe('reel jobs: users enqueue ids only', () => {
  it('a reel job needs a reel of the job\'s project; the input stays empty', async () => {
    await expect(enqueue(A, 'reel_hooks', projectA, reelA)).resolves.toBeTruthy();
    await expect(enqueue(A, 'reel_descriptions', projectA, reelA)).resolves.toBeTruthy();
    await expect(enqueue(A, 'reel_hooks', projectA2, reelA)).rejects.toThrow(/row-level security/);
    await expect(enqueue(A, 'reel_hooks', projectA, null)).rejects.toThrow(/ai_jobs_reel_shape|row-level security/);
    await expect(enqueue(B, 'reel_hooks', projectB, reelA)).rejects.toThrow(/row-level security|foreign key/);
    await expect(enqueue(A, 'reel_hooks', projectA, reelB)).rejects.toThrow(/row-level security|foreign key/);
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (kind, project_id, reel_id, input) values ('reel_hooks', $1, $2, '{"reel":{"topic":"x"}}')`, [projectA, reelA]))).rejects.toThrow(/permission denied/);
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (kind, project_id, reel_id, status) values ('reel_hooks', $1, $2, 'done')`, [projectA, reelA]))).rejects.toThrow(/permission denied/);
    const content = (await as(db, A, (q) => one<{ id: string }>(q, `insert into content_projects (project_id) values ($1) returning id`, [projectA]))).id;
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (kind, project_id, reel_id, content_project_id) values ('reel_hooks', $1, $2, $3)`, [projectA, reelA, content]))).rejects.toThrow(/row-level security/);
    /* Only reel jobs name a reel. */
    await expect(enqueue(A, 'strategy', projectA, reelA)).rejects.toThrow(/ai_jobs_reel_shape|row-level security/);
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (kind, project_id, content_project_id, reel_id) values ('generate', $1, $2, $3)`, [projectA, content, reelA]))).rejects.toThrow(/ai_jobs_reel_shape|row-level security/);
    await db.exec(`delete from ai_jobs; delete from content_projects;`);
  });

  it('a single-item job needs an item of that reel and of the job\'s kind', async () => {
    const h = await item(A, reelA, 'hook', 'Tinta');
    const d = await item(A, reelA, 'description', 'Descriere tinta');
    const other = await newReel(A, projectA, 'Alt');
    const foreignItem = await item(A, other, 'hook', 'Din alt reel');
    await expect(enqueue(A, 'reel_hooks', projectA, reelA, h)).resolves.toBeTruthy();
    await expect(enqueue(A, 'reel_descriptions', projectA, reelA, d)).resolves.toBeTruthy();
    await expect(enqueue(A, 'reel_hooks', projectA, reelA, d)).rejects.toThrow(/row-level security/);
    await expect(enqueue(A, 'reel_hooks', projectA, reelA, foreignItem)).rejects.toThrow(/row-level security/);
    const itemB = await item(B, reelB, 'hook', 'Al lui B');
    await expect(enqueue(A, 'reel_hooks', projectA, reelA, itemB)).rejects.toThrow(/row-level security|foreign key/);
    await db.exec(`delete from ai_jobs;`);
    await as(db, A, async (q) => { await q.query(`delete from reel_items where reel_id = $1`, [reelA]); await q.query(`delete from reels where id = $1`, [other]); });
  });
});

describe('apply_reel_job', () => {
  it('owner only; a batch appends once (idempotent), marks the reel ready and skips texts it already has', async () => {
    const j1 = await enqueue(A, 'reel_hooks', projectA, reelA);
    await finish(j1, hooks('Unu', 'Doi', 'doi ', 'Trei'));
    await expect(apply(B, reelA, j1)).rejects.toThrow(/reel not found/);
    for (let k = 0; k < 3; k++) await apply(A, reelA, j1);
    const got = await items(reelA, 'hook');
    expect(got.map((i) => [i.text, i.position, i.spoken, i.ai_job_id])).toEqual([['Unu', 0, 'zis Unu', j1], ['Doi', 1, 'zis Doi', j1], ['Trei', 2, 'zis Trei', j1]]);
    const reel = await as(db, A, (q) => one<{ status: string; hooks_job_id: string }>(q, `select status, hooks_job_id from reels where id = $1`, [reelA]));
    expect(reel).toEqual({ status: 'ready', hooks_job_id: j1 });

    /* "Generate more": appended after, without repeating. */
    const j2 = await enqueue(A, 'reel_hooks', projectA, reelA);
    await finish(j2, hooks('UNU', 'Patru'));
    await apply(A, reelA, j2);
    expect((await items(reelA, 'hook')).map((i) => [i.text, i.position])).toEqual([['Unu', 0], ['Doi', 1], ['Trei', 2], ['Patru', 3]]);
  });

  it('never applies an older batch after a newer one', async () => {
    const older = await enqueue(A, 'reel_descriptions', projectA, reelA);
    await as(db, 'service', (q) => q.query(`update ai_jobs set created_at = now() - interval '1 hour' where id = $1`, [older]));
    const newer = await enqueue(A, 'reel_descriptions', projectA, reelA);
    const desc = (t: string) => ({ descriptions: [{ text: t, cta: 'Salveaza', hashtags: ['#inot', '#dimineata'] }] });
    await finish(older, desc('Vechi'));
    await finish(newer, desc('Nou'));
    await apply(A, reelA, newer);
    await apply(A, reelA, older);
    expect((await items(reelA, 'description')).map((i) => [i.text, i.cta, i.hashtags])).toEqual([['Nou', 'Salveaza', '#inot #dimineata']]);
  });

  it('a single-item job replaces only that item, once, and an older one never overwrites a newer one', async () => {
    const [first, second] = await items(reelA, 'hook');
    const older = await enqueue(A, 'reel_hooks', projectA, reelA, first!.id);
    await as(db, 'service', (q) => q.query(`update ai_jobs set created_at = now() - interval '1 minute' where id = $1`, [older]));
    const newer = await enqueue(A, 'reel_hooks', projectA, reelA, first!.id);
    await finish(older, hooks('Varianta veche'));
    await finish(newer, hooks('Varianta noua'));
    await as(db, A, (q) => q.query(`update reel_items set source = 'edited' where id = $1`, [first!.id]));
    for (let k = 0; k < 2; k++) await apply(A, reelA, newer);
    await apply(A, reelA, older);
    const after = await items(reelA, 'hook');
    expect(after.find((i) => i.id === first!.id)).toMatchObject({ text: 'Varianta noua', spoken: 'zis Varianta noua', ai_job_id: newer, source: 'ai', position: 0 });
    expect(after.find((i) => i.id === second!.id)!.text).toBe('Doi');
    expect(after).toHaveLength(4);
  });

  it('stops at 30 items per kind, refuses a job of another reel and a result off the contract', async () => {
    const j = await enqueue(A, 'reel_hooks', projectA, reelA);
    await finish(j, hooks(...Array.from({ length: 40 }, (_, i) => `Hook nou ${i}`)));
    await apply(A, reelA, j);
    expect(await items(reelA, 'hook')).toHaveLength(30);
    const other = await newReel(A, projectA, 'Alt');
    const jo = await enqueue(A, 'reel_hooks', projectA, other);
    await finish(jo, hooks('x'));
    await expect(apply(A, reelA, jo)).rejects.toThrow(/job not found/);
    const bad = await enqueue(A, 'reel_descriptions', projectA, other);
    await finish(bad, { hooks: [] });
    await expect(apply(A, other, bad)).rejects.toThrow(/invalid reel result/);
    const queued = await enqueue(A, 'reel_descriptions', projectA, other);
    await expect(apply(A, other, queued)).rejects.toThrow(/job not found/);
  });
});

describe('cascade', () => {
  it('deleting a reel removes its items and jobs; deleting a project removes its reels', async () => {
    await as(db, A, (q) => q.query(`delete from reels where id = $1`, [reelA]));
    expect((await as(db, A, (q) => q.query(`select 1 from reel_items where reel_id = $1`, [reelA]))).rows).toEqual([]);
    expect((await as(db, A, (q) => q.query(`select 1 from ai_jobs where reel_id = $1`, [reelA]))).rows).toEqual([]);
    await as(db, A, (q) => q.query(`delete from projects where id = $1`, [projectA]));
    expect((await as(db, A, (q) => q.query(`select 1 from reels where project_id = $1`, [projectA]))).rows).toEqual([]);
  });
});
