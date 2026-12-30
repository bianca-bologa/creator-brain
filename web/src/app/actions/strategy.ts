'use server';
/* Strategy server actions: generate, edit a section, approve. The strategy service does the work. */
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { approveDraft, editSection, generateStrategy } from '@/server/services/strategy';

type Fail = { ok: false; error: 'generic' | 'stale' | 'limit' | 'invalid' };
const fail = (where: string, e: unknown): Fail => {
  if (e instanceof ZodError) return { ok: false, error: 'invalid' };
  if (e instanceof RepoError && e.code === 'conflict') return { ok: false, error: 'stale' };
  if (e instanceof RepoError && e.code === 'limit') return { ok: false, error: 'limit' };
  console.error(`[strategy] ${where} failed:`, e instanceof RepoError ? e.code : e instanceof Error ? e.name : 'unknown');
  return { ok: false, error: 'generic' };
};

export async function generateStrategyAction(projectId: string): Promise<{ ok: true; jobId: string } | Fail> {
  const ctx = await requireUser();
  try {
    const job = await generateStrategy(ctx, projectId, await getLocale());
    return { ok: true, jobId: job.id };
  } catch (e) { return fail('generate', e); }
}

export async function saveSectionAction(projectId: string, edit: { section: string; body: string; said?: string; hypothesis?: string }): Promise<{ ok: true } | Fail> {
  const ctx = await requireUser();
  try {
    await editSection(ctx, projectId, edit);
    return { ok: true };
  } catch (e) { return fail('edit', e); }
}

export async function approveStrategyAction(projectId: string, strategyId: string, seenUpdatedAt: string): Promise<{ ok: true } | Fail> {
  const ctx = await requireUser();
  try {
    await approveDraft(ctx, projectId, strategyId, seenUpdatedAt);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail('approve', e); }
}
