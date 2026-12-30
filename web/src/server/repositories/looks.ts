/* Looks (saved design systems). Every query filters on user_id explicitly in addition to RLS, and input is validated
   with zod here, whatever the caller. Stored style and parts are read leniently (parseStyle, parseParts), so a look
   saved by an older version still opens. The database also caps looks per project and checks the default look. */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { categoryId, parseParts, starter } from '@/lib/looks/blocks';
import { parseStyle } from '@/lib/looks/schema';
import type { LookParts, LookStyle } from '@/lib/looks/style';
import type { Database, Json, LookRow } from '@/types/db';
import { Uuid } from '../validation/common';
import { LookCreate, LookSave } from '../validation/look';
import { RepoError, fromPostgrest } from './errors';

type Db = SupabaseClient<Database>;

export type LookView = {
  id: string;
  projectId: string;
  name: string;
  category: ReturnType<typeof categoryId>;
  templateId: string | null;
  parts: LookParts;
  style: LookStyle;
  createdAt: string;
  updatedAt: string;
};

const COLUMNS = 'id, project_id, name, category, template_id, parts, style, created_at, updated_at';
type Row = Pick<LookRow, 'id' | 'project_id' | 'name' | 'category' | 'template_id' | 'parts' | 'style' | 'created_at' | 'updated_at'>;

export const toLookView = (r: Row): LookView => ({
  id: r.id, projectId: r.project_id, name: r.name, category: categoryId(r.category),
  templateId: starter(r.template_id) ? r.template_id : null,
  parts: parseParts(r.parts), style: parseStyle(r.style), createdAt: r.created_at, updatedAt: r.updated_at,
});

const id = (v: string) => { const p = Uuid.safeParse(v); if (!p.success) throw new RepoError('not_found'); return p.data; };

/** A project's looks, most recently changed first. */
export async function listLooks(db: Db, userId: string, projectId: string): Promise<LookView[]> {
  const pid = id(projectId);
  const { data, error } = await db.from('looks').select(COLUMNS).eq('user_id', Uuid.parse(userId)).eq('project_id', pid)
    .order('updated_at', { ascending: false }).limit(100);
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as Row[]).map(toLookView);
}

export async function getLook(db: Db, userId: string, lookId: string): Promise<LookView> {
  const lid = id(lookId);
  const { data, error } = await db.from('looks').select(COLUMNS).eq('user_id', Uuid.parse(userId)).eq('id', lid).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toLookView(data as Row);
}

export async function createLook(db: Db, userId: string, projectId: string, input: unknown): Promise<LookView> {
  const pid = id(projectId);
  const v = LookCreate.parse(input);
  const { data, error } = await db.from('looks').insert({
    user_id: Uuid.parse(userId), project_id: pid, name: v.name, category: v.category, template_id: v.templateId,
    parts: v.parts as unknown as Json, style: v.style as unknown as Json,
  }).select(COLUMNS).single();
  if (error) throw fromPostgrest(error);
  return toLookView(data as Row);
}

/**
 * Saves the Look builder. Only writes when the look is still the version the editor started from: a save from a
 * stale tab gets `conflict` instead of silently overwriting newer changes.
 */
export async function saveLook(db: Db, userId: string, lookId: string, input: unknown): Promise<LookView> {
  const lid = id(lookId);
  const v = LookSave.parse(input);
  const uid = Uuid.parse(userId);
  const { data, error } = await db.from('looks')
    .update({ name: v.name, category: v.category, parts: v.parts as unknown as Json, style: v.style as unknown as Json })
    .eq('user_id', uid).eq('id', lid).eq('updated_at', v.seenUpdatedAt).select(COLUMNS).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (data) return toLookView(data as Row);
  await getLook(db, userId, lid); // not_found when it is gone (or not ours)
  throw new RepoError('conflict');
}

export async function deleteLook(db: Db, userId: string, lookId: string): Promise<void> {
  const lid = id(lookId);
  const { data, error } = await db.from('looks').delete().eq('user_id', Uuid.parse(userId)).eq('id', lid).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}

/** Sets (or clears, with null) the project's default look. The look must belong to the project. */
export async function setDefaultLook(db: Db, userId: string, projectId: string, lookId: string | null): Promise<void> {
  const pid = id(projectId);
  if (lookId !== null) {
    const look = await getLook(db, userId, lookId);
    if (look.projectId !== pid) throw new RepoError('not_found');
  }
  const lid = lookId === null ? null : id(lookId);
  const { data, error } = await db.from('projects').update({ default_look_id: lid })
    .eq('user_id', Uuid.parse(userId)).eq('id', pid).select('id').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
}

/** How many posts use each look of a project (for the delete confirmation). */
export async function lookUsage(db: Db, userId: string, projectId: string): Promise<Record<string, number>> {
  const pid = id(projectId);
  const { data, error } = await db.from('content_projects').select('look_id').eq('user_id', Uuid.parse(userId)).eq('project_id', pid)
    .not('look_id', 'is', null).limit(5000);
  if (error) throw fromPostgrest(error);
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { look_id: string | null }[]) if (r.look_id) out[r.look_id] = (out[r.look_id] ?? 0) + 1;
  return out;
}
