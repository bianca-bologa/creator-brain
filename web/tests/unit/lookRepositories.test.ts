/* The looks repository with a mocked Supabase client: explicit user filters, validation before writing, the
   stale-write check, and lenient reads. */
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { STARTERS } from '@/lib/looks';
import { DEFAULT_STYLE } from '@/lib/looks/style';
import { createLook, deleteLook, getLook, listLooks, lookUsage, saveLook, setDefaultLook } from '@/server/repositories/looks';
import { mockDb, opsOf } from './supabaseMock';

const U = '11111111-1111-4111-8111-111111111111';
const P = '33333333-3333-4333-8333-333333333333';
const K = '55555555-5555-4555-8555-555555555555';
const ok = (data: unknown) => ({ data, error: null });
const T = STARTERS[0]!;
const row = (o: Record<string, unknown> = {}) => ({ id: K, project_id: P, name: 'Mine', category: 'all', template_id: T.id, parts: T.parts, style: T.style, created_at: 'c', updated_at: 'u1', ...o });
const input = { name: 'Mine', category: 'travel', templateId: T.id, parts: T.parts, style: T.style };

describe('looks repository', () => {
  it('lists a project\'s looks filtered by user and project', async () => {
    const { db, calls } = mockDb({ looks: ok([row()]) });
    const [l] = await listLooks(db, U, P);
    expect(l).toMatchObject({ id: K, projectId: P, name: 'Mine', templateId: T.id, parts: T.parts, style: T.style, updatedAt: 'u1' });
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['project_id', P]]);
    await expect(listLooks(db, U, 'nope')).rejects.toMatchObject({ code: 'not_found' });
    expect(calls).toHaveLength(1);
  });

  it('reads damaged rows leniently', async () => {
    const { db } = mockDb({ looks: ok(row({ category: 'Humour', template_id: 'gone', parts: { palette: 'x' }, style: { colorText: 'nope' } })) });
    const l = await getLook(db, U, K);
    expect(l.category).toBe('humour');
    expect(l.templateId).toBeNull();
    expect(l.parts).toEqual({ pairing: null, palette: null, treatment: null });
    expect(l.style).toEqual(DEFAULT_STYLE);
  });

  it('validates before inserting and sets the owner and project', async () => {
    const { db, calls } = mockDb({ looks: ok(row()) });
    await createLook(db, U, P, input);
    expect(opsOf(calls[0], 'insert')[0]?.[0]).toEqual({ user_id: U, project_id: P, name: 'Mine', category: 'travel', template_id: T.id, parts: T.parts, style: T.style });
    await expect(createLook(db, U, P, { ...input, style: { ...T.style, colorText: 'red' } })).rejects.toBeInstanceOf(ZodError);
    expect(calls).toHaveLength(1);
  });

  it('maps the per-project limit to a limit error', async () => {
    const { db } = mockDb({ looks: { data: null, error: { code: '53400', message: 'too many looks' } } });
    await expect(createLook(db, U, P, input)).rejects.toMatchObject({ code: 'limit' });
  });

  it('saves only the version the editor started from', async () => {
    const { db, calls } = mockDb({ looks: [ok(row({ updated_at: 'u2' }))] });
    const { templateId: _t, ...rest } = input;
    expect((await saveLook(db, U, K, { ...rest, seenUpdatedAt: 'u1' })).updatedAt).toBe('u2');
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['id', K], ['updated_at', 'u1']]);
    expect(Object.keys(opsOf(calls[0], 'update')[0]?.[0] as object).sort()).toEqual(['category', 'name', 'parts', 'style']);
  });

  it('reports a stale save as conflict and a missing look as not_found', async () => {
    const { templateId: _t, ...rest } = input;
    const stale = mockDb({ looks: [ok(null), ok(row())] });
    await expect(saveLook(stale.db, U, K, { ...rest, seenUpdatedAt: 'old' })).rejects.toMatchObject({ code: 'conflict' });
    const gone = mockDb({ looks: [ok(null), ok(null)] });
    await expect(saveLook(gone.db, U, K, { ...rest, seenUpdatedAt: 'old' })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('deletes with the user filter and reports nothing deleted as not_found', async () => {
    const { db, calls } = mockDb({ looks: [ok([{ id: K }]), ok([])] });
    await deleteLook(db, U, K);
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', U], ['id', K]]);
    await expect(deleteLook(db, U, K)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('sets the default only to a look of the same project', async () => {
    const { db, calls } = mockDb({ looks: ok(row()), projects: ok({ id: P }) });
    await setDefaultLook(db, U, P, K);
    const upd = calls.find((c) => c.table === 'projects');
    expect(opsOf(upd, 'update')[0]?.[0]).toEqual({ default_look_id: K });
    expect(opsOf(upd, 'eq')).toEqual([['user_id', U], ['id', P]]);
    const other = mockDb({ looks: ok(row({ project_id: '44444444-4444-4444-8444-444444444444' })), projects: ok({ id: P }) });
    await expect(setDefaultLook(other.db, U, P, K)).rejects.toMatchObject({ code: 'not_found' });
    expect(other.calls.some((c) => c.table === 'projects')).toBe(false);
  });

  it('counts posts per look', async () => {
    const { db } = mockDb({ content_projects: ok([{ look_id: K }, { look_id: K }, { look_id: P }]) });
    expect(await lookUsage(db, U, P)).toEqual({ [K]: 2, [P]: 1 });
  });
});
