/* Projects. Every query filters on user_id explicitly in addition to RLS, so a mistake in one layer is caught by the
   other. Input is validated with zod here, at the boundary, whatever the caller (server action, route handler). */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { mergeFollowups, parseFollowups, type Followup } from '@/lib/onboarding';
import type { Database, Json, ProjectRow } from '@/types/db';
import { Uuid } from '../validation/common';
import { FollowupAnswers, ProjectCreate, ProjectUpdate } from '../validation/project';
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

/** The most recently touched project whose onboarding is not finished, so "new project" resumes it. */
export async function findUnfinishedProject(db: Db, userId: string): Promise<Pick<ProjectRow, 'id' | 'onboarding_step' | 'onboarded'> | null> {
  const { data, error } = await db.from('projects').select('id, onboarding_step, onboarded')
    .eq('user_id', Uuid.parse(userId)).eq('onboarded', false).order('updated_at', { ascending: false }).limit(1);
  if (error) throw fromPostgrest(error);
  return ((data ?? [])[0] as Pick<ProjectRow, 'id' | 'onboarding_step' | 'onboarded'> | undefined) ?? null;
}

async function writeFollowups(db: Db, userId: string, projectId: string, patch: { followups: Followup[]; followups_job_id?: string }) {
  const { data, error } = await db.from('projects').update({ ...patch, followups: patch.followups as unknown as Json })
    .eq('user_id', Uuid.parse(userId)).eq('id', Uuid.parse(projectId)).select('*').maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return data as ProjectRow;
}

/** Stores the questions of a finished followups job (once per job), keeping answers to questions with the same id. */
export async function applyFollowupQuestions(db: Db, userId: string, project: ProjectRow, jobId: string, questions: { id: string; question: string }[]): Promise<ProjectRow> {
  return writeFollowups(db, userId, project.id, { followups: mergeFollowups(parseFollowups(project.followups), questions), followups_job_id: Uuid.parse(jobId) });
}

/** Saves answers and skips. Only questions that are already stored can be answered; their text cannot be changed. */
export async function saveFollowupAnswers(db: Db, userId: string, projectId: string, input: unknown): Promise<Followup[]> {
  const v = FollowupAnswers.parse(input);
  const project = await getProject(db, userId, projectId);
  const next = parseFollowups(project.followups).map((q) => ({
    ...q,
    answer: q.id in v.answers ? (v.answers[q.id] ?? '') : q.answer,
    skipped: q.skipped || v.skipped.includes(q.id),
  }));
  return parseFollowups((await writeFollowups(db, userId, projectId, { followups: next })).followups);
}

/** Setup progress for the dashboard checklist: saved looks and generated posts. */
export async function projectProgress(db: Db, userId: string, projectId: string): Promise<{ looks: number; generated: number }> {
  const uid = Uuid.parse(userId), pid = Uuid.parse(projectId);
  const [looks, generated] = await Promise.all([
    db.from('looks').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('project_id', pid),
    db.from('content_projects').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('project_id', pid).not('generated_at', 'is', null),
  ]);
  if (looks.error) throw fromPostgrest(looks.error);
  if (generated.error) throw fromPostgrest(generated.error);
  return { looks: looks.count ?? 0, generated: generated.count ?? 0 };
}
