/* Onboarding steps 1-5 on the server: autosave, submit with the step rules, the AI follow-up questions.
   Callers are the server actions (and later /api/v1 handlers); all data access goes through the repositories. */
import 'server-only';
import { foldFollowups, isFormStep, parseFollowups, patchFromValues, todayIso, validateStep, draftValues, type Followup, type FormStep, type StepErrors, type Values } from '@/lib/onboarding';
import { FollowupsResult, type Lang } from '@/shared/ai/schemas';
import type { ProjectRow } from '@/types/db';
import { AI } from '../ai';
import type { AuthedContext } from '../auth/session';
import { latestAiJob, type AiJobView } from '../repositories/aiJobs';
import { RepoError } from '../repositories/errors';
import { applyFollowupQuestions, createProject, getProject, updateProject } from '../repositories/projects';
import { listStrategies } from '../repositories/strategies';
import { projectContext } from './projectContext';

const asStep = (n: number): FormStep => { if (!isFormStep(n)) throw new RepoError('not_found'); return n; };
const strings = (v: unknown): Record<string, string> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string')) : {});

/** Only the fields of this step, as strings: anything else the client sends is ignored. */
export function cleanValues(step: FormStep, raw: unknown): Values {
  const src = strings(raw);
  const allowed = new Set(
    step === 1 ? ['info.name', 'info.creator', 'info.platform', 'info.url', 'info.followers', 'info.country', 'info.language', 'info.status']
      : step === 5 ? ['extra'] : Object.keys(src).filter((k) => k.startsWith(step === 2 ? 'profile.' : step === 3 ? 'audience.' : 'objectives.')),
  );
  return Object.fromEntries(Object.entries(src).filter(([k]) => allowed.has(k)));
}

const followersOf = (step: FormStep, values: Values, p: ProjectRow | null) => {
  if (step === 1 && values['info.followers'] && /^\d+$/.test(values['info.followers'].trim())) return Number(values['info.followers']);
  return p?.followers ?? null;
};

export type SaveResult = { projectId: string | null; saved: boolean };

/**
 * Autosave. Stores what is valid so far and silently leaves out what is not (it is checked on Continue).
 * A new project is created by the first save that has a name.
 */
export async function saveDraft(ctx: AuthedContext, projectId: string | null, stepN: number, raw: unknown, lang: Lang, now = new Date()): Promise<SaveResult> {
  const step = asStep(stepN);
  const values = cleanValues(step, raw);
  let project = projectId ? await getProject(ctx.db, ctx.user.id, projectId) : null;
  const safe = draftValues(step, values, { currentFollowers: followersOf(step, values, project), today: todayIso(now) });
  if (!project) {
    if (step !== 1 || !safe['info.name']?.trim()) return { projectId: null, saved: false };
    project = await createProject(ctx.db, ctx.user.id, { name: safe['info.name'], creatorName: safe['info.creator'] ?? '', platform: safe['info.platform'] || 'instagram', lang });
  }
  const patch = patchFromValues(step, safe, project);
  if (step === 1 && !String(patch.name ?? '').trim()) delete patch.name;
  if (Object.keys(patch).length) await updateProject(ctx.db, ctx.user.id, project.id, patch);
  return { projectId: project.id, saved: true };
}

export type SubmitResult = { ok: true; projectId: string; next: string } | { ok: false; errors: StepErrors; projectId: string | null };

/** Continue: checks the step rules, saves, advances the resume point. Step 5 finishes onboarding (step 6 is the strategy). */
export async function submitStep(ctx: AuthedContext, projectId: string | null, stepN: number, raw: unknown, lang: Lang, now = new Date()): Promise<SubmitResult> {
  const step = asStep(stepN);
  const values = cleanValues(step, raw);
  let project = projectId ? await getProject(ctx.db, ctx.user.id, projectId) : null;
  if (!project && step !== 1) throw new RepoError('not_found');
  const errors = validateStep(step, values, { currentFollowers: followersOf(step, values, project), today: todayIso(now) });
  if (Object.keys(errors).length) return { ok: false, errors, projectId: project?.id ?? null };
  if (!project) project = await createProject(ctx.db, ctx.user.id, { name: values['info.name'] ?? '', creatorName: values['info.creator'] ?? '', platform: values['info.platform'] || 'instagram', lang });
  const patch: Record<string, unknown> = patchFromValues(step, values, project);
  if (step < 5) {
    patch.onboardingStep = Math.max(project.onboarding_step, step + 1);
  } else {
    const folded = foldFollowups(parseFollowups(project.followups), strings(project.profile), strings(project.audience));
    Object.assign(patch, folded, { onboarded: true, onboardingStep: 6 });
  }
  const saved = await updateProject(ctx.db, ctx.user.id, project.id, patch);
  if (step < 5) return { ok: true, projectId: saved.id, next: `/onboarding/${saved.id}/${step + 1}` };
  /* Editing after the strategy was approved: back to the strategy, which offers to regenerate from the new answers. */
  const approved = (await listStrategies(ctx.db, ctx.user.id, saved.id)).some((s) => s.status === 'approved');
  const next = approved ? '/strategy?saved=1' : `/onboarding/${saved.id}/6`;
  return { ok: true, projectId: saved.id, next };
}

export type FollowupsState = { project: ProjectRow; followups: Followup[]; job: AiJobView | null };

/** Step 5: applies a finished followups job once, and returns the job to show while one is pending or failed. */
export async function loadFollowups(ctx: AuthedContext, projectId: string): Promise<FollowupsState> {
  let project = await getProject(ctx.db, ctx.user.id, projectId);
  const job = await latestAiJob(ctx.db, ctx.user.id, project.id, 'followups');
  if (job?.status === 'done' && job.result && project.followups_job_id !== job.id) {
    const r = FollowupsResult.safeParse(job.result.data);
    if (r.success) project = await applyFollowupQuestions(ctx.db, ctx.user.id, project, job.id, r.data.questions);
  }
  const shown = job && job.status !== 'done' ? job : null;
  return { project, followups: parseFollowups(project.followups), job: shown };
}

/** Asks the AI which important information is missing. A job that is still waiting is reused, never duplicated. */
export async function requestFollowups(ctx: AuthedContext, projectId: string, lang: Lang): Promise<AiJobView> {
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const last = await latestAiJob(ctx.db, ctx.user.id, project.id, 'followups');
  if (last && (last.status === 'queued' || last.status === 'running')) return last;
  return AI.followups(ctx, { projectId: project.id, lang }, { project: projectContext(project) });
}
