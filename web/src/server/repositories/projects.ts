/* Projects. Every query filters on user_id explicitly in addition to RLS, so a mistake in one layer is caught by the
   other. Input is validated with zod here, at the boundary, whatever the caller (server action, route handler). */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, ProjectRow } from '@/types/db';
import { Uuid } from '../validation/common';
import { ProjectCreate, ProjectUpdate } from '../validation/project';
import { RepoError, fromPostgrest } from './errors';

type Db = SupabaseClient<Database>;

export type ProjectSummary = Pick<ProjectRow, 'id' | 'name' | 'creator_name' | 'platform' | 'followers' | 'onboarded' | 'updated_at'>;
const SUMMARY = 'id, name, creator_name, platform, followers, onboarded, updated_at';

export async function listProjects(db: Db, userId: string): Promise<ProjectSummary[]> {
  const { data, error } = await db.from('projects').select(SUMMARY).eq('user_id', Uuid.parse(userId)).order('updated_at', { ascending: false }).limit(100);
  if (error) throw fromPostgrest(error);
  return (data ?? []) as ProjectSummary[];
}

export async function getProject(db: Db, userId: string, projectId: string): Promise<ProjectRow> {
  const id = Uuid.safeParse(projectId);
  if (!id.success) throw new RepoError('not_found');
  const { data, error } = await db.from('projects').select('*').eq('user_id', Uuid.parse(userId)).eq('id', id.data).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return data as ProjectRow;
}

export async function createProject(db: Db, userId: string, input: unknown): Promise<ProjectRow> {
  const v = ProjectCreate.parse(input);
  const { data, error } = await db.from('projects')
    .insert({ user_id: Uuid.parse(userId), name: v.name, creator_name: v.creatorName, platform: v.platform, lang: v.lang })
    .select('*').single();
  if (error) throw fromPostgrest(error);
  return data as ProjectRow;
}

export async function updateProject(db: Db, userId: string, projectId: string, input: unknown): Promise<ProjectRow> {
  const id = Uuid.safeParse(projectId);
  if (!id.success) throw new RepoError('not_found');
  const v = ProjectUpdate.parse(input);
  const patch: Database['public']['Tables']['projects']['Update'] = {};
  if (v.name !== undefined) patch.name = v.name;
  if (v.creatorName !== undefined) patch.creator_name = v.creatorName;
  if (v.platform !== undefined) patch.platform = v.platform;
  if (v.accountUrl !== undefined) patch.account_url = v.accountUrl;
  if (v.followers !== undefined) patch.followers = v.followers;
  if (v.country !== undefined) patch.country = v.country;
  if (v.primaryLanguage !== undefined) patch.primary_language = v.primaryLanguage;
  if (v.accountStatus !== undefined) patch.account_status = v.accountStatus;
  if (v.profile !== undefined) patch.profile = v.profile;
  if (v.audience !== undefined) patch.audience = v.audience;
  if (v.objectives !== undefined) patch.objectives = v.objectives;
  if (v.extra !== undefined) patch.extra = v.extra;
  if (v.onboardingStep !== undefined) patch.onboarding_step = v.onboardingStep;
  if (v.onboarded !== undefined) patch.onboarded = v.onboarded;
  const { data, error } = await db.from('projects').update(patch).eq('user_id', Uuid.parse(userId)).eq('id', id.data).select('*').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return data as ProjectRow;
}

export async function deleteProject(db: Db, userId: string, projectId: string): Promise<void> {
  const id = Uuid.safeParse(projectId);
  if (!id.success) throw new RepoError('not_found');
  const { data, error } = await db.from('projects').delete().eq('user_id', Uuid.parse(userId)).eq('id', id.data).select('id');
  if (error) throw fromPostgrest(error);
  if (!data?.length) throw new RepoError('not_found');
}
