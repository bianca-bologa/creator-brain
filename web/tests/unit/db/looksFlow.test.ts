/* Looks end to end on real Postgres (PGlite with the migrations and RLS), through supabase-js and the fake PostgREST:
   create from a starter (first look becomes the default), duplicate, save with the stale-write check, set default,
   delete (the default moves on), owner isolation, the per-project cap and the same-project rule for defaults. */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STARTERS } from '@/lib/looks';
import type { AuthedContext } from '@/server/auth/session';
import { getLook, listLooks, setDefaultLook } from '@/server/repositories/looks';
import { createProject, getProject, updateProject } from '@/server/repositories/projects';
import { createFromStarter, duplicateLook, loadLook, loadLooks, makeDefault, removeLook, saveBuilder } from '@/server/services/looks';
import type { Database } from '@/types/db';
import { as, freshDb } from './harness';
import { createFakeSupabase, fakeToken } from '../../support/fakeSupabase';

const A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };
const B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' };

let server: Server;
let fake: Awaited<ReturnType<typeof createFakeSupabase>>;
let ctxA: AuthedContext, ctxB: AuthedContext;
let projectId: string, otherProjectId: string;

beforeAll(async () => {
  fake = await createFakeSupabase({ users: [A, B], serviceKey: 'sb_secret_test_only_000000000000' });
  server = await fake.listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client = (u: typeof A) => createClient<Database>(url, 'sb_publishable_test_only_0000', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${fakeToken(u)}` } },
  });
  ctxA = { db: client(A), user: A };
  ctxB = { db: client(B), user: B };
  projectId = (await createProject(ctxA.db, A.id, { name: 'Ilinca IG', creatorName: 'Ilinca Pavel' })).id;
  otherProjectId = (await createProject(ctxA.db, A.id, { name: 'Ilinca TikTok', creatorName: 'Ilinca Pavel', platform: 'tiktok' })).id;
});
afterAll(async () => { server?.close(); await fake?.close(); });

describe('looks flow', () => {
  let first: string, copy: string;

  it('creates the creator\'s copy of a starter, named in the UI language, as the default', async () => {
    const look = await createFromStarter(ctxA, projectId, 'bold-typography', 'ro');
    first = look.id;
    expect(look.name).toBe('Tipografie indrazneata · Ilinca');
    expect(look.templateId).toBe('bold-typography');
    expect(look.style).toEqual(STARTERS[1]!.style);
    expect((await getProject(ctxA.db, A.id, projectId)).default_look_id).toBe(first);
  });

  it('"Build a new look" starts from the blank starter and keeps the existing default', async () => {
    const look = await createFromStarter(ctxA, projectId, null, 'en');
    expect(look.name).toBe('New look');
    expect(look.templateId).toBe('minimal-editorial');
    expect((await loadLooks(ctxA, projectId)).defaultLookId).toBe(first);
  });

  it('duplicates a look with a copy name', async () => {
    const d = await duplicateLook(ctxA, projectId, first, 'ro');
    copy = d.id;
    expect(d.name).toBe('Tipografie indrazneata · Ilinca (copie)');
    expect(d.style).toEqual((await getLook(ctxA.db, A.id, first)).style);
    await expect(duplicateLook(ctxA, otherProjectId, first, 'ro')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('saves the builder, then refuses a save based on the old version', async () => {
    const before = await getLook(ctxA.db, A.id, copy);
    const edit = { name: 'Bianca Editorial', category: 'humour', parts: { ...before.parts, palette: null }, style: { ...before.style, colorText: '#123456', headSize: 100, position: 'top' } };
    const saved = await saveBuilder(ctxA, copy, { ...edit, seenUpdatedAt: before.updatedAt });
    expect(saved).toMatchObject({ name: 'Bianca Editorial', category: 'humour', parts: { palette: null } });
    expect(saved.style).toMatchObject({ colorText: '#123456', headSize: 100, position: 'top' });
    expect(saved.updatedAt).not.toBe(before.updatedAt);
    await expect(saveBuilder(ctxA, copy, { ...edit, name: 'Stale tab', seenUpdatedAt: before.updatedAt })).rejects.toMatchObject({ code: 'conflict' });
    expect((await getLook(ctxA.db, A.id, copy)).name).toBe('Bianca Editorial');
    /* Reload after the save: the stored values come back. */
    const { look, isDefault } = await loadLook(ctxA, copy);
    expect(look.style.headSize).toBe(100);
    expect(isDefault).toBe(false);
  });

  it('rejects invalid styles before they reach the database', async () => {
    const l = await getLook(ctxA.db, A.id, copy);
    await expect(saveBuilder(ctxA, copy, { name: 'x', category: 'all', parts: l.parts, style: { ...l.style, fontPrimary: 'evil' }, seenUpdatedAt: l.updatedAt })).rejects.toThrow();
  });

  it('sets the default, and moves it on when the default look is deleted', async () => {
    await makeDefault(ctxA, projectId, copy);
    expect((await loadLooks(ctxA, projectId)).defaultLookId).toBe(copy);
    await removeLook(ctxA, projectId, copy);
    const after = await loadLooks(ctxA, projectId);
    expect(after.looks.map((l) => l.id)).not.toContain(copy);
    expect(after.defaultLookId).toBe(after.looks[0]?.id);
    expect(after.looks).toHaveLength(2);
  });

  it('keeps other users out', async () => {
    expect(await listLooks(ctxB.db, B.id, projectId)).toEqual([]);
    await expect(getLook(ctxB.db, B.id, first)).rejects.toMatchObject({ code: 'not_found' });
    await expect(createFromStarter(ctxB, projectId, 'sporty', 'en')).rejects.toMatchObject({ code: 'not_found' });
    await expect(removeLook(ctxB, projectId, first)).rejects.toMatchObject({ code: 'not_found' });
    /* Even with a forged user id the filter and RLS return nothing. */
    expect(await listLooks(ctxB.db, A.id, projectId)).toEqual([]);
  });

  it('refuses a default look from another project (repository and database)', async () => {
    await expect(setDefaultLook(ctxA.db, A.id, otherProjectId, first)).rejects.toMatchObject({ code: 'not_found' });
    await expect(ctxA.db.from('projects').update({ default_look_id: first }).eq('id', otherProjectId).select('id')).resolves.toMatchObject({ error: { code: '23514' } });
    await expect(updateProject(ctxA.db, A.id, otherProjectId, { name: 'Still fine' })).resolves.toMatchObject({ name: 'Still fine' });
  });
});

describe('looks rules in the database', () => {
  it('caps looks per project at 50', async () => {
    const db = await freshDb();
    await db.query(`insert into auth.users (id, email) values ($1, 'a@example.com')`, [A.id]);
    await as(db, A.id, async (q) => {
      const p = (await q.query<{ id: string }>(`insert into projects (name) values ('P') returning id`)).rows[0]!.id;
      for (let i = 0; i < 50; i++) await q.query(`insert into looks (project_id, name) values ($1, $2)`, [p, `L${i}`]);
      await expect(q.query(`insert into looks (project_id, name) values ($1, 'one too many')`, [p])).rejects.toMatchObject({ code: '53400' });
      const p2 = (await q.query<{ id: string }>(`insert into projects (name) values ('P2') returning id`)).rows[0]!.id;
      await expect(q.query(`insert into looks (project_id, name) values ($1, 'other project')`, [p2])).resolves.toBeTruthy();
    });
    await db.close();
  });

  it('clears the default when its look is deleted', async () => {
    const db = await freshDb();
    await db.query(`insert into auth.users (id, email) values ($1, 'a@example.com')`, [A.id]);
    await as(db, A.id, async (q) => {
      const p = (await q.query<{ id: string }>(`insert into projects (name) values ('P') returning id`)).rows[0]!.id;
      const l = (await q.query<{ id: string }>(`insert into looks (project_id, name) values ($1, 'L') returning id`, [p])).rows[0]!.id;
      await q.query(`update projects set default_look_id = $1 where id = $2`, [l, p]);
      await q.query(`delete from looks where id = $1`, [l]);
      expect((await q.query<{ d: string | null }>(`select default_look_id as d from projects where id = $1`, [p])).rows[0]?.d).toBeNull();
    });
    await db.close();
  });
});
