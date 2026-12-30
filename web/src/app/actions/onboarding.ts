'use server';
/* Onboarding server actions (steps 1-5). Thin: they verify the user, call the onboarding service and map errors to
   codes the form can show. Never log user content. */
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { ZodError } from 'zod';
import type { StepErrors } from '@/lib/onboarding';
import { PREF_COOKIE_OPTIONS, PROJECT_COOKIE } from '@/lib/preferences';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { saveFollowupAnswers } from '@/server/repositories/projects';
import { loadFollowups, requestFollowups, saveDraft, submitStep } from '@/server/services/onboarding';

type Fail = { ok: false; error: 'save' | 'not_found' | 'limit' };
const fail = (where: string, e: unknown): Fail => {
  if (e instanceof RepoError && (e.code === 'not_found' || e.code === 'limit')) return { ok: false, error: e.code };
  console.error(`[onboarding] ${where} failed:`, e instanceof ZodError ? 'invalid_input' : e instanceof RepoError ? e.code : e instanceof Error ? e.name : 'unknown');
  return { ok: false, error: 'save' };
};

const remember = async (projectId: string) => (await cookies()).set(PROJECT_COOKIE, projectId, PREF_COOKIE_OPTIONS);

export async function saveOnboardingDraft(projectId: string | null, step: number, values: Record<string, string>): Promise<{ ok: true; projectId: string | null; saved: boolean } | Fail> {
  const ctx = await requireUser();
  try {
    const r = await saveDraft(ctx, projectId, step, values, await getLocale());
    if (r.projectId && r.projectId !== projectId) { await remember(r.projectId); revalidatePath('/', 'layout'); }
    return { ok: true, ...r };
  } catch (e) { return fail('save', e); }
}

export async function submitOnboardingStep(projectId: string | null, step: number, values: Record<string, string>): Promise<{ ok: true; projectId: string; next: string } | { ok: false; errors: StepErrors; projectId: string | null } | Fail> {
  const ctx = await requireUser();
  try {
    const r = await submitStep(ctx, projectId, step, values, await getLocale());
    if (r.ok) { await remember(r.projectId); revalidatePath('/', 'layout'); }
    return r;
  } catch (e) { return fail('submit', e); }
}

export async function requestFollowupsAction(projectId: string): Promise<{ ok: true; jobId: string } | Fail> {
  const ctx = await requireUser();
  try {
    const job = await requestFollowups(ctx, projectId, await getLocale());
    return { ok: true, jobId: job.id };
  } catch (e) { return fail('followups', e); }
}

export async function saveFollowupAnswersAction(projectId: string, input: { answers?: Record<string, string>; skipped?: string[] }): Promise<{ ok: true } | Fail> {
  const ctx = await requireUser();
  try {
    await saveFollowupAnswers(ctx.db, ctx.user.id, projectId, { answers: input.answers ?? {}, skipped: input.skipped ?? [] });
    return { ok: true };
  } catch (e) { return fail('followup answers', e); }
}

/** Re-reads step 5 after a followups job finished (the service applies the questions once). */
export async function refreshFollowupsAction(projectId: string): Promise<{ ok: true } | Fail> {
  const ctx = await requireUser();
  try { await loadFollowups(ctx, projectId); return { ok: true }; } catch (e) { return fail('followups refresh', e); }
}
