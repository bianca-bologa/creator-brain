/* The creator strategy on the server: generate (enqueue a job), apply a finished job to the draft exactly once,
   edit a section, approve (a new version; the previous one is archived), and the version history.
   Callers are Server Components, server actions and /api/v1 handlers; data access goes through the repositories. */
import 'server-only';
import { todayIso } from '@/lib/onboarding';
import { changedSections, docFromResult, type HistoryEntry, type StrategyDoc } from '@/lib/strategy';
import { StrategyResult, type Lang } from '@/shared/ai/schemas';
import type { ProjectRow } from '@/types/db';
import { AI } from '../ai';
import type { AuthedContext } from '../auth/session';
import { latestAiJob, type AiJobView } from '../repositories/aiJobs';
import { RepoError } from '../repositories/errors';
import { getProject, updateProject } from '../repositories/projects';
import { approveStrategyVersion, createDraft, listStrategies, updateDraft, type StrategyView } from '../repositories/strategies';
import { SectionEdit } from '../validation/strategy';
import { projectContext } from './projectContext';


export type StrategyState = {
  project: ProjectRow;
  draft: StrategyView | null;
  approved: StrategyView | null;
  /** Approved and archived versions, newest first, with the sections that changed from the version before. */
  history: HistoryEntry[];
  /** The latest strategy job while it is waiting, running or failed (a finished one has been applied). */
  job: AiJobView | null;
};

const nextVersion = (rows: StrategyView[]) => rows.reduce((m, r) => Math.max(m, r.version), 0) + 1;

export function buildHistory(rows: StrategyView[]): HistoryEntry[] {
  const done = rows.filter((r): r is StrategyView & { status: 'approved' | 'archived' } => r.status === 'approved' || r.status === 'archived')
    .sort((a, b) => a.version - b.version);
  return done.map((r, i) => ({ id: r.id, version: r.version, status: r.status, approvedAt: r.approvedAt, changes: changedSections(i ? (done[i - 1] as StrategyView).doc : null, r.doc) })).reverse();
}

/**
 * Puts a finished job's strategy into the draft, once per job (strategies.ai_job_id is unique): it replaces the
 * current draft, or becomes a new draft version when there is none. Returns the versions after the write, or null
 * when there was nothing to apply.
 */
export async function applyStrategyJob(ctx: AuthedContext, projectId: string, rows: StrategyView[], job: AiJobView): Promise<StrategyView[] | null> {
  if (job.status !== 'done' || !job.result || rows.some((r) => r.aiJobId === job.id)) return null;
  const parsed = StrategyResult.safeParse(job.result.data);
  if (!parsed.success) return null;
  const write = { doc: docFromResult(parsed.data), lang: job.result.lang, source: job.result.mode === 'mock' ? 'mock' as const : 'ai' as const, model: job.result.model, aiJobId: job.id };
  const draft = rows.find((r) => r.status === 'draft');
  try {
    const saved = draft ? await updateDraft(ctx.db, ctx.user.id, draft.id, write) : await createDraft(ctx.db, ctx.user.id, projectId, nextVersion(rows), write);
    return [saved, ...rows.filter((r) => r.id !== saved.id)].sort((a, b) => b.version - a.version);
  } catch (e) {
    /* Another request (a refresh racing a prefetch, a second tab) applied it first: the unique job id or the
       one-draft index refused this write. Read what that request stored. */
    if (e instanceof RepoError && (e.code === 'conflict' || e.code === 'not_found')) return listStrategies(ctx.db, ctx.user.id, projectId, { fresh: true });
    throw e;
  }
}

export async function loadStrategy(ctx: AuthedContext, projectId: string): Promise<StrategyState> {
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const [first, job] = await Promise.all([listStrategies(ctx.db, ctx.user.id, project.id), latestAiJob(ctx.db, ctx.user.id, project.id, 'strategy')]);
  const rows = (job ? await applyStrategyJob(ctx, project.id, first, job) : null) ?? first;
  return {
    project,
    draft: rows.find((r) => r.status === 'draft') ?? null,
    approved: rows.find((r) => r.status === 'approved') ?? null,
    history: buildHistory(rows),
    job: job && job.status !== 'done' ? job : null,
  };
}

/**
 * Enqueues a strategy job from the saved answers. A job that is still waiting or running is reused, so a double
 * tap or a reload never queues the same work twice.
 */
export async function generateStrategy(ctx: AuthedContext, projectId: string, lang: Lang, now = new Date()): Promise<AiJobView> {
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  if (!project.name || !project.creator_name) throw new RepoError('conflict', 'onboarding incomplete');
  const last = await latestAiJob(ctx.db, ctx.user.id, project.id, 'strategy');
  if (last && (last.status === 'queued' || last.status === 'running')) return last;
  return AI.strategy(ctx, { projectId: project.id, lang }, { project: projectContext(project), today: todayIso(now) });
}

/** Saves one edited section into the draft; editing an approved strategy starts a new draft from it. */
export async function editSection(ctx: AuthedContext, projectId: string, input: unknown): Promise<StrategyView> {
  const edit = SectionEdit.parse(input);
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const rows = await listStrategies(ctx.db, ctx.user.id, project.id);
  const draft = rows.find((r) => r.status === 'draft');
  const base = draft ?? rows.find((r) => r.status === 'approved');
  if (!base) throw new RepoError('not_found');
  const prev = base.doc[edit.section];
  const doc: StrategyDoc = {
    ...base.doc,
    [edit.section]: { ...prev, body: edit.body, said: edit.said ?? prev.said, hypothesis: edit.hypothesis ?? prev.hypothesis },
  };
  const write = { doc, lang: base.lang, source: 'edited' as const };
  return draft ? updateDraft(ctx.db, ctx.user.id, draft.id, write) : createDraft(ctx.db, ctx.user.id, project.id, nextVersion(rows), { ...write, model: base.model });
}

/** Approves the project's current draft. It becomes the context for every later AI job of this project. */
export async function approveDraft(ctx: AuthedContext, projectId: string, strategyId: string, seenUpdatedAt?: string): Promise<StrategyView> {
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const rows = await listStrategies(ctx.db, ctx.user.id, project.id);
  const draft = rows.find((r) => r.status === 'draft');
  /* Only the draft the person was looking at: approving a stale page after a regeneration must not approve new text. */
  if (!draft || draft.id !== strategyId || (seenUpdatedAt && draft.updatedAt !== seenUpdatedAt)) throw new RepoError('conflict', 'draft changed');
  const approved = await approveStrategyVersion(ctx.db, ctx.user.id, draft.id);
  if (!project.onboarded || project.onboarding_step !== 6) await updateProject(ctx.db, ctx.user.id, project.id, { onboarded: true, onboardingStep: 6 });
  return approved;
}

/** The approved strategy, or null (dashboard and later content jobs). */
export async function approvedStrategy(ctx: AuthedContext, projectId: string): Promise<{ approved: StrategyView | null; hasDraft: boolean }> {
  const rows = await listStrategies(ctx.db, ctx.user.id, projectId);
  return { approved: rows.find((r) => r.status === 'approved') ?? null, hasDraft: rows.some((r) => r.status === 'draft') };
}
