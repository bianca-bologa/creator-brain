/* Runs the real migrations on Postgres (PGlite) with a Supabase stand-in, then checks the access rules as the
   `anon`, `authenticated` and `service_role` roles. */
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, as, freshDb } from './harness';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

let db: PGlite;
let projectA: string;
let contentA: string;

const one = async <T>(q: PGlite, sql: string, params: unknown[] = []) => (await q.query<T>(sql, params)).rows[0] as T;

beforeAll(async () => {
  db = await freshDb();
  await db.query(`insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')`, [A, B]);
  projectA = (await as(db, A, (q) => one<{ id: string }>(q, `insert into projects (name) values ('A project') returning id`))).id;
  contentA = (await as(db, A, (q) => one<{ id: string }>(q, `insert into content_projects (project_id, title) values ($1, 'Post') returning id`, [projectA]))).id;
});
afterAll(async () => { await db.close(); });

describe('migrations', () => {
  it('can be applied twice (idempotent-friendly)', async () => {
    await expect(applyMigrations(db)).resolves.toBeUndefined();
  });

  it('enable RLS on every public table', async () => {
    const rows = (await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`)).rows;
    expect(rows.length).toBeGreaterThanOrEqual(11);
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });
});

describe('security hardening migration on existing data', () => {
  it('stops instead of keeping a stored path that does not fit', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { PGlite } = await import('@electric-sql/pglite');
    const { migrationFiles } = await import('./harness');
    const dir = join(__dirname, '..', '..', '..', 'supabase', 'migrations');
    const files = migrationFiles();
    const last = files.findIndex((f) => f.includes('security_hardening'));
    const old = new PGlite();
    await old.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'));
    for (const f of files.slice(0, last)) await old.exec(readFileSync(join(dir, f), 'utf8'));
    await old.query(`insert into auth.users (id, email) values ($1, 'a@example.com')`, [A]);
    const p = (await old.query<{ id: string }>(`insert into projects (user_id, name) values ($1, 'P') returning id`, [A])).rows[0]!.id;
    const c = (await old.query<{ id: string }>(`insert into content_projects (user_id, project_id) values ($1, $2) returning id`, [A, p])).rows[0]!.id;
    await old.query(`insert into media_assets (user_id, content_project_id, storage_path, mime_type, byte_size) values ($1, $2, $3, 'image/jpeg', 10)`, [A, c, `${A}/%2e%2e/${B}/p/c/m.jpg`]);
    await expect(old.exec(readFileSync(join(dir, files[last]!), 'utf8'))).rejects.toThrow(/media_assets_path_shape/);
    await old.close();
  });
});

describe('owner scoping', () => {
  it('fills user_id from auth.uid() and lets the owner read the row', async () => {
    const row = await as(db, A, (q) => one<{ user_id: string }>(q, `select user_id from projects where id = $1`, [projectA]));
    expect(row.user_id).toBe(A);
  });

  it('hides other users\' rows from select, update and delete', async () => {
    await as(db, B, async (q) => {
      expect((await q.query(`select * from projects`)).rows).toEqual([]);
      expect((await q.query(`select * from content_projects`)).rows).toEqual([]);
      expect((await q.query(`update projects set name = 'pwned' where id = $1`, [projectA])).affectedRows).toBe(0);
      expect((await q.query(`delete from projects where id = $1`, [projectA])).affectedRows).toBe(0);
    });
    const row = await as(db, A, (q) => one<{ name: string }>(q, `select name from projects where id = $1`, [projectA]));
    expect(row.name).toBe('A project');
  });

  it('refuses rows written in another user\'s name', async () => {
    await expect(as(db, B, (q) => q.query(`insert into projects (user_id, name) values ($1, 'x')`, [A]))).rejects.toThrow(/row-level security/);
  });

  it('refuses a child row attached to another user\'s parent', async () => {
    await expect(as(db, B, (q) => q.query(`insert into strategies (project_id, version) values ($1, 1)`, [projectA]))).rejects.toThrow(/foreign key/);
    await expect(as(db, B, (q) => q.query(`insert into slides (content_project_id) values ($1)`, [contentA]))).rejects.toThrow(/foreign key/);
  });

  it('never lets the owner change user_id', async () => {
    await expect(as(db, A, (q) => q.query(`update projects set user_id = $1 where id = $2`, [B, projectA]))).rejects.toThrow();
  });

  it('gives anon no access at all', async () => {
    await expect(as(db, null, (q) => q.query(`select * from projects`))).rejects.toThrow(/permission denied/);
    await expect(as(db, null, (q) => q.query(`insert into projects (name) values ('x')`))).rejects.toThrow(/permission denied/);
  });

  it('pins media storage paths to the owner\'s folder', async () => {
    const id = randomUUID();
    await expect(as(db, A, (q) => q.query(
      `insert into media_assets (id, content_project_id, storage_path, mime_type, byte_size) values ($1, $2, $3, 'image/jpeg', 10)`,
      [id, contentA, `${B}/${projectA}/${contentA}/${id}.jpg`]))).rejects.toThrow(/media_assets_path_owner/);
    await expect(as(db, A, (q) => q.query(
      `insert into media_assets (id, content_project_id, storage_path, mime_type, byte_size) values ($1, $2, $3, 'image/jpeg', 10)`,
      [id, contentA, `${A}/${projectA}/${contentA}/${id}.jpg`]))).resolves.toBeTruthy();
  });

  it('accepts only the exact path the app builds: "<owner>/<project>/<post>/<id>.<ext>"', async () => {
    const projectA2 = (await as(db, A, (q) => one<{ id: string }>(q, `insert into projects (name) values ('A2') returning id`))).id;
    const insert = (id: string, path: string, preview: string | null = null, content = contentA) => as(db, A, (q) => q.query(
      `insert into media_assets (id, content_project_id, storage_path, preview_path, mime_type, byte_size) values ($1, $2, $3, $4, 'image/jpeg', 10)`,
      [id, content, path, preview]));
    const id = randomUUID();
    const dir = `${A}/${projectA}/${contentA}`;
    const crafted = [
      `${A}/%2e%2e/${B}/${projectA}/${contentA}/${id}.jpg`, // the encoded traversal from the review
      `${A}/%2e%2e/${B}/p/c/m.jpg`, `${A}/../${B}/${projectA}/${contentA}/${id}.jpg`, `${A}/./${projectA}/${contentA}/${id}.jpg`,
      `${dir}/${id}.jpg?x=1`, `${dir}/${id}.jpg#x`, `${dir}\\${id}.jpg`, `${dir}//${id}.jpg`, `${dir}/x/${id}.jpg`,
      `${dir}/${randomUUID()}.jpg`, `${dir}/${id}.JPG`, `${dir}/${id}.svg`, `${dir}/${id}.preview.jpg`, `${dir}/${id}.jpg\n`,
      `${A}/${projectA}/${randomUUID()}/${id}.jpg`, `${A}/not-a-uuid/${contentA}/${id}.jpg`, `${A}/${projectA.toUpperCase()}/${contentA}/${id}.jpg`,
    ];
    /* Refused by the CHECK, or earlier by the project trigger (BEFORE triggers run first) when the 2nd segment is off. */
    const refused = /media_assets_path_shape|media_assets_path_owner|does not match the post's project/;
    for (const path of crafted) await expect(insert(id, path), path).rejects.toThrow(refused);
    /* The shape is right but the project is another one of the owner's: refused by the trigger. */
    await expect(insert(id, `${A}/${projectA2}/${contentA}/${id}.jpg`)).rejects.toThrow(/does not match the post's project/);
    /* Previews: the same folder and id, ".preview.jpg". */
    for (const preview of [`${dir}/${id}.jpg`, `${dir}/${randomUUID()}.preview.jpg`, `${A}/%2e%2e/${B}/${projectA}/${contentA}/${id}.preview.jpg`, `${A}/${projectA2}/${contentA}/${id}.preview.jpg`]) {
      await expect(insert(id, `${dir}/${id}.jpg`, preview), preview).rejects.toThrow(/media_assets_preview_shape|media_assets_preview_owner|does not match the post's project/);
    }
    await expect(insert(id, `${dir}/${id}.jpg`, `${dir}/${id}.preview.jpg`)).resolves.toBeTruthy();
    /* A stored path cannot be rewritten into another folder afterwards, nor can the post move to another project. */
    await expect(as(db, A, (q) => q.query(`update media_assets set storage_path = $2 where id = $1`, [id, `${A}/%2e%2e/${B}/${projectA}/${contentA}/${id}.jpg`]))).rejects.toThrow(refused);
    await expect(as(db, A, (q) => q.query(`update media_assets set preview_path = $2 where id = $1`, [id, `${A}/${projectA2}/${contentA}/${id}.preview.jpg`]))).rejects.toThrow(/media_assets_preview_shape/);
    await expect(as(db, A, (q) => q.query(`update content_projects set project_id = $2 where id = $1`, [contentA, projectA2]))).rejects.toThrow(/cannot move to another project/);
    /* The worker's identity is held to the same rules. */
    await expect(as(db, 'service', (q) => q.query(`update media_assets set storage_path = $2 where id = $1`, [id, `${A}/${projectA}/${contentA}/../${id}.jpg`]))).rejects.toThrow(/media_assets_path_shape/);
    await as(db, A, (q) => q.query(`delete from media_assets where id = $1`, [id]));
    await as(db, A, (q) => q.query(`delete from projects where id = $1`, [projectA2]));
  });

  it('keeps updated_at current through the trigger', async () => {
    const before = await as(db, A, (q) => one<{ updated_at: Date }>(q, `select updated_at from projects where id = $1`, [projectA]));
    await new Promise((r) => setTimeout(r, 10));
    const after = await as(db, A, (q) => one<{ updated_at: Date }>(q, `update projects set extra = 'x' where id = $1 returning updated_at`, [projectA]));
    expect(new Date(after.updated_at).getTime()).toBeGreaterThan(new Date(before.updated_at).getTime());
  });
});

describe('strategies', () => {
  it('allow one draft per project and approve versions atomically', async () => {
    await as(db, A, async (q) => {
      const v1 = await one<{ id: string }>(q, `insert into strategies (project_id, version) values ($1, 1) returning id`, [projectA]);
      await expect(q.query(`insert into strategies (project_id, version) values ($1, 2)`, [projectA])).rejects.toThrow(/strategies_one_draft/);
      await q.query(`select approve_strategy($1)`, [v1.id]);
      const v2 = await one<{ id: string }>(q, `insert into strategies (project_id, version) values ($1, 2) returning id`, [projectA]);
      await q.query(`select approve_strategy($1)`, [v2.id]);
      const rows = (await q.query<{ version: number; status: string }>(`select version, status from strategies where project_id = $1 order by version`, [projectA])).rows;
      expect(rows).toEqual([{ version: 1, status: 'archived' }, { version: 2, status: 'approved' }]);
    });
  });

  it('cannot approve another user\'s strategy', async () => {
    const s = await as(db, A, (q) => one<{ id: string }>(q, `select id from strategies where project_id = $1 limit 1`, [projectA]));
    await expect(as(db, B, (q) => q.query(`select approve_strategy($1)`, [s.id]))).rejects.toThrow(/not found/);
  });
});

describe('storage bucket "media"', () => {
  it('is private and only lets users touch their own folder', async () => {
    const bucket = await one<{ public: boolean }>(db, `select public from storage.buckets where id = 'media'`);
    expect(bucket.public).toBe(false);
    await as(db, A, (q) => q.query(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${A}/p/c/1.jpg`]));
    await expect(as(db, A, (q) => q.query(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${B}/p/c/1.jpg`]))).rejects.toThrow(/row-level security/);
    await expect(as(db, A, (q) => q.query(`insert into storage.objects (bucket_id, name) values ('media', 'loose.jpg')`))).rejects.toThrow(/row-level security/);
    expect((await as(db, B, (q) => q.query(`select * from storage.objects`))).rows).toEqual([]);
    expect((await as(db, B, (q) => q.query(`delete from storage.objects`))).affectedRows).toBe(0);
  });
});

describe('ai_jobs', () => {
  const enqueue = (uid: string, project: string) =>
    as(db, uid, (q) => one<{ id: string; status: string; user_id: string }>(q,
      `insert into ai_jobs (project_id, kind, lang) values ($1, 'strategy', 'ro') returning id, status, user_id`, [project]));

  it('lets the owner enqueue and read, but not write input, status or results', async () => {
    const job = await enqueue(A, projectA);
    expect(job).toMatchObject({ status: 'queued', user_id: A });
    /* The input is built by the worker from the owner's rows; a user cannot write it (it was how a crafted photo path got in). */
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (project_id, kind, input) values ($1, 'strategy', '{"a":1}')`, [projectA]))).rejects.toThrow(/permission denied/);
    expect(await as(db, A, (q) => one<{ input: unknown }>(q, `select input from ai_jobs where id = $1`, [job.id]))).toEqual({ input: {} });
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (project_id, kind, status) values ($1, 'strategy', 'done')`, [projectA]))).rejects.toThrow(/permission denied/);
    await expect(as(db, A, (q) => q.query(`insert into ai_jobs (project_id, kind, result) values ($1, 'strategy', '{}')`, [projectA]))).rejects.toThrow(/permission denied/);
    await expect(as(db, A, (q) => q.query(`update ai_jobs set status = 'done', result = '{}' where id = $1`, [job.id]))).rejects.toThrow(/permission denied/);
    await expect(as(db, A, (q) => q.query(`delete from ai_jobs where id = $1`, [job.id]))).rejects.toThrow(/permission denied/);
    expect((await as(db, B, (q) => q.query(`select * from ai_jobs`))).rows).toEqual([]);
    await expect(as(db, B, (q) => q.query(`insert into ai_jobs (project_id, kind) values ($1, 'strategy')`, [projectA]))).rejects.toThrow(/foreign key/);
  });

  it('keeps the worker functions away from users', async () => {
    await expect(as(db, A, (q) => q.query(`select * from claim_ai_job('me')`))).rejects.toThrow(/permission denied/);
    await expect(as(db, A, (q) => q.query(`select complete_ai_job(gen_random_uuid(), 'me', '{}')`))).rejects.toThrow(/permission denied/);
    await expect(as(db, null, (q) => q.query(`select * from claim_ai_job('me')`))).rejects.toThrow(/permission denied/);
  });

  it('claims, retries with backoff, fails for good after max attempts, and completes', async () => {
    await db.exec(`delete from ai_jobs`);
    const job = await enqueue(A, projectA);
    await as(db, 'service', async (q) => {
      const claimed = (await q.query<{ id: string; attempts: number; status: string }>(`select * from claim_ai_job('w1')`)).rows;
      expect(claimed).toHaveLength(1);
      expect(claimed[0]).toMatchObject({ id: job.id, attempts: 1, status: 'running' });
      expect((await q.query(`select * from claim_ai_job('w2')`)).rows).toEqual([]); // nothing else queued

      expect(await one<{ s: string }>(q, `select fail_ai_job($1, 'w1', 'timeout', 3600) as s`, [job.id])).toEqual({ s: 'queued' });
      expect((await q.query(`select * from claim_ai_job('w1')`)).rows).toEqual([]); // backoff not elapsed
      await q.query(`update ai_jobs set next_attempt_at = now() where id = $1`, [job.id]);
      expect((await q.query(`select * from claim_ai_job('w1')`)).rows).toHaveLength(1);
      expect(await one<{ ok: boolean }>(q, `select complete_ai_job($1, 'other-worker', '{"x":1}') as ok`, [job.id])).toEqual({ ok: false });
      expect(await one<{ ok: boolean }>(q, `select complete_ai_job($1, 'w1', '{"x":1}') as ok`, [job.id])).toEqual({ ok: true });
    });
    const done = await as(db, A, (q) => one<{ status: string; result: unknown; attempts: number }>(q, `select status, result, attempts from ai_jobs where id = $1`, [job.id]));
    expect(done).toEqual({ status: 'done', result: { x: 1 }, attempts: 2 });

    const job2 = await enqueue(A, projectA);
    await as(db, 'service', async (q) => {
      for (let i = 0; i < 3; i++) {
        await q.query(`update ai_jobs set next_attempt_at = now() where id = $1`, [job2.id]);
        expect((await q.query(`select * from claim_ai_job('w1')`)).rows).toHaveLength(1);
        const s = await one<{ s: string }>(q, `select fail_ai_job($1, 'w1', 'bad output', 1) as s`, [job2.id]);
        expect(s.s).toBe(i < 2 ? 'queued' : 'error');
      }
    });
  });

  it('requeues jobs left running by a worker that died', async () => {
    await db.exec(`delete from ai_jobs`);
    const job = await enqueue(A, projectA);
    await as(db, 'service', async (q) => {
      await q.query(`select * from claim_ai_job('w1')`);
      await q.query(`update ai_jobs set started_at = now() - interval '1 hour' where id = $1`, [job.id]);
      const again = (await q.query<{ id: string; attempts: number }>(`select * from claim_ai_job('w2', 900)`)).rows;
      expect(again[0]).toMatchObject({ id: job.id, attempts: 2 });
    });
  });

  it('caps unfinished jobs per user', async () => {
    await db.exec(`delete from ai_jobs`);
    for (let i = 0; i < 20; i++) await enqueue(A, projectA);
    await expect(enqueue(A, projectA)).rejects.toThrow(/too many unfinished/);
    await db.exec(`delete from ai_jobs`);
  });

  it('caps jobs per user per 24 hours, finished ones included', async () => {
    await db.exec(`delete from ai_jobs`);
    await db.query(`insert into ai_jobs (user_id, project_id, kind, status, created_at) select $1, $2, 'strategy', 'done', now() - interval '1 hour' from generate_series(1, 199)`, [A, projectA]);
    await db.query(`insert into ai_jobs (user_id, project_id, kind, status, created_at) select $1, $2, 'strategy', 'done', now() - interval '25 hours' from generate_series(1, 50)`, [A, projectA]);
    await expect(enqueue(A, projectA)).resolves.toBeTruthy(); // the 200th today
    await expect(enqueue(A, projectA)).rejects.toThrow(/too many AI jobs today/);
    await db.exec(`delete from ai_jobs`);
  });

  it('a post job needs a post of the job\'s project; a project job takes none', async () => {
    const projectA2 = (await as(db, A, (q) => one<{ id: string }>(q, `insert into projects (name) values ('A2') returning id`))).id;
    const ins = (kind: string, project: string, content: string | null) => as(db, A, (q) => q.query(
      `insert into ai_jobs (kind, project_id, content_project_id) values ($1, $2, $3)`, [kind, project, content]));
    for (const kind of ['image_analysis', 'angles', 'generate']) {
      await expect(ins(kind, projectA, null), kind).rejects.toThrow(/row-level security/);
      await expect(ins(kind, projectA2, contentA), kind).rejects.toThrow(/row-level security/);
      await expect(ins(kind, projectA, contentA), kind).resolves.toBeTruthy();
    }
    await expect(ins('strategy', projectA, contentA)).rejects.toThrow(/row-level security/);
    await expect(ins('followups', projectA, null)).resolves.toBeTruthy();
    await db.exec(`delete from ai_jobs`);
    await as(db, A, (q) => q.query(`delete from projects where id = $1`, [projectA2]));
  });

  it('exposes worker liveness read-only', async () => {
    await as(db, 'service', (q) => q.query(`select worker_heartbeat('mac', '0.1.0')`));
    const rows = (await as(db, A, (q) => q.query<{ id: string }>(`select id from ai_workers`))).rows;
    expect(rows).toEqual([{ id: 'mac' }]);
    await expect(as(db, A, (q) => q.query(`select worker_heartbeat('evil')`))).rejects.toThrow(/permission denied/);
    await expect(as(db, A, (q) => q.query(`insert into ai_workers (id) values ('evil')`))).rejects.toThrow(/permission denied/);
  });
});

describe('content studio (step 4 migration)', () => {
  const media = (q: PGlite, content: string, n: number) => {
    const id = randomUUID();
    return q.query(`insert into media_assets (id, content_project_id, storage_path, mime_type, byte_size, position) values ($1, $2, $3, 'image/jpeg', 10, $4)`,
      [id, content, `${A}/${projectA}/${content}/${id}.jpg`, n]);
  };
  const doneJob = async (content: string, result: unknown) => {
    const job = await as(db, A, (q) => one<{ id: string }>(q, `insert into ai_jobs (kind, project_id, content_project_id) values ('generate', $1, $2) returning id`, [projectA, content]));
    await as(db, 'service', (q) => q.query(`update ai_jobs set status = 'done', result = $2 where id = $1`, [job.id, JSON.stringify(result)]));
    return job.id;
  };

  it('caps a post at 10 media files', async () => {
    const c = (await as(db, A, (q) => one<{ id: string }>(q, `insert into content_projects (project_id) values ($1) returning id`, [projectA]))).id;
    await as(db, A, async (q) => { for (let n = 0; n < 10; n++) await media(q, c, n); });
    await expect(as(db, A, (q) => media(q, c, 10))).rejects.toThrow(/too many media files/);
  });

  it('pins preview paths to the owner\'s folder', async () => {
    const id = randomUUID();
    await expect(as(db, A, (q) => q.query(
      `insert into media_assets (id, content_project_id, storage_path, preview_path, mime_type, byte_size) values ($1, $2, $3, $4, 'image/jpeg', 10)`,
      [id, contentA, `${A}/${projectA}/${contentA}/${id}.jpg`, `${B}/${projectA}/${contentA}/${id}.preview.jpg`]))).rejects.toThrow(/media_assets_preview_owner/);
  });

  it('a post can only point at its owner\'s jobs', async () => {
    const projectB = (await as(db, B, (q) => one<{ id: string }>(q, `insert into projects (name) values ('B') returning id`))).id;
    const contentB = (await as(db, B, (q) => one<{ id: string }>(q, `insert into content_projects (project_id) values ($1) returning id`, [projectB]))).id;
    const jobB = (await as(db, B, (q) => one<{ id: string }>(q, `insert into ai_jobs (kind, project_id, content_project_id) values ('angles', $1, $2) returning id`, [projectB, contentB]))).id;
    await expect(as(db, A, (q) => q.query(`update content_projects set angles_job_id = $1 where id = $2`, [jobB, contentA]))).rejects.toThrow(/foreign key/);
    await as(db, B, (q) => q.query(`delete from projects where id = $1`, [projectB]));
  });

  it('apply_generate_job: owner only, idempotent, photos must belong to the post', async () => {
    const c = (await as(db, A, (q) => one<{ id: string }>(q, `insert into content_projects (project_id) values ($1) returning id`, [projectA]))).id;
    const mid = randomUUID();
    const m = (await as(db, A, (q) => one<{ id: string }>(q, `insert into media_assets (id, content_project_id, storage_path, mime_type, byte_size) values ($1, $2, $3, 'image/jpeg', 10) returning id`,
      [mid, c, `${A}/${projectA}/${c}/${mid}.jpg`]))).id;
    const data = (mediaId: string) => ({ mode: 'mock', model: null, lang: 'ro', data: {
      hooks: [{ text: 'Ora 6', type: 'story', why: '' }, { text: 'Alta', type: 'curiosity', why: '' }],
      slides: [{ mediaId, role: 'hook', heading: '*Ora* 6', body: '' }],
      captions: [{ kind: 'short', text: 's' }, { kind: 'story', text: 'p' }, { kind: 'community', text: 'c' }],
      ctas: [{ type: 'question', text: 'q' }], hashtags: ['#inot', '#dimineata'], keywords: ['inot'] } });
    const job = await doneJob(c, data(m));
    await expect(as(db, null, (q) => q.query(`select public.apply_generate_job($1, $2)`, [c, job]))).rejects.toThrow(/permission denied/);
    await expect(as(db, B, (q) => q.query(`select public.apply_generate_job($1, $2)`, [c, job]))).rejects.toThrow(/content not found/);
    for (let k = 0; k < 2; k++) await as(db, A, (q) => q.query(`select public.apply_generate_job($1, $2)`, [c, job]));
    const counts = await as(db, A, (q) => one<Record<string, unknown>>(q, `select
      (select count(*)::int from hooks where content_project_id = $1) h, (select count(*)::int from slides where content_project_id = $1) s,
      (select heading from slides where content_project_id = $1) heading, (select text from captions where content_project_id = $1 and selected) cap,
      (select hashtags from content_projects where id = $1) tags, (select status from content_projects where id = $1) status`, [c]));
    expect(counts).toEqual({ h: 2, s: 1, heading: '*Ora* 6', cap: 'p', tags: '#inot #dimineata', status: 'ready' });
    /* A result whose slide points at another post's photo is refused. */
    const foreign = (await as(db, A, (q) => one<{ id: string }>(q, `select id from media_assets where content_project_id <> $1 limit 1`, [c]))).id;
    const bad = await doneJob(c, data(foreign));
    await expect(as(db, A, (q) => q.query(`select public.apply_generate_job($1, $2)`, [c, bad]))).rejects.toThrow(/not part of this post/);
  });
});

describe('cascade', () => {
  it('deleting a project removes all its rows', async () => {
    await as(db, A, (q) => q.query(`delete from projects where id = $1`, [projectA]));
    const counts = await one<Record<string, number>>(db, `select
      (select count(*)::int from content_projects) c, (select count(*)::int from strategies) s,
      (select count(*)::int from media_assets) m, (select count(*)::int from ai_jobs) j`);
    expect(counts).toEqual({ c: 0, s: 0, m: 0, j: 0 });
  });
});
