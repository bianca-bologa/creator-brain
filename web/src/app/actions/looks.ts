'use server';
/* Looks server actions: create from a starter, duplicate, delete, set default, save the Look builder.
   The looks service does the work; every action verifies the user first. */
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { createFromStarter, duplicateLook, makeDefault, removeLook, saveBuilder } from '@/server/services/looks';

export type LookFail = { ok: false; error: 'generic' | 'stale' | 'limit' | 'invalid' | 'not_found' };
const fail = (where: string, e: unknown): LookFail => {
  if (e instanceof ZodError) return { ok: false, error: 'invalid' };
  if (e instanceof RepoError && e.code === 'conflict') return { ok: false, error: 'stale' };
  if (e instanceof RepoError && e.code === 'limit') return { ok: false, error: 'limit' };
  if (e instanceof RepoError && e.code === 'not_found') return { ok: false, error: 'not_found' };
  console.error(`[looks] ${where} failed:`, e instanceof RepoError ? e.code : e instanceof Error ? e.name : 'unknown');
  return { ok: false, error: 'generic' };
};
const refresh = () => { revalidatePath('/looks'); revalidatePath('/'); };

/** templateId null: "Build a new look" (the blank starter). */
export async function createLookAction(projectId: string, templateId: string | null): Promise<{ ok: true; id: string } | LookFail> {
  const ctx = await requireUser();
  try {
    const look = await createFromStarter(ctx, String(projectId), templateId === null ? null : String(templateId), await getLocale());
    refresh();
    return { ok: true, id: look.id };
  } catch (e) { return fail('create', e); }
}

export async function duplicateLookAction(projectId: string, lookId: string): Promise<{ ok: true; id: string } | LookFail> {
  const ctx = await requireUser();
  try {
    const look = await duplicateLook(ctx, String(projectId), String(lookId), await getLocale());
    refresh();
    return { ok: true, id: look.id };
  } catch (e) { return fail('duplicate', e); }
}

export async function deleteLookAction(projectId: string, lookId: string): Promise<{ ok: true } | LookFail> {
  const ctx = await requireUser();
  try {
    await removeLook(ctx, String(projectId), String(lookId));
    refresh();
    return { ok: true };
  } catch (e) { return fail('delete', e); }
}

export async function setDefaultLookAction(projectId: string, lookId: string): Promise<{ ok: true } | LookFail> {
  const ctx = await requireUser();
  try {
    await makeDefault(ctx, String(projectId), String(lookId));
    refresh();
    return { ok: true };
  } catch (e) { return fail('default', e); }
}

export async function saveLookAction(lookId: string, input: unknown): Promise<{ ok: true; updatedAt: string } | LookFail> {
  const ctx = await requireUser();
  try {
    const look = await saveBuilder(ctx, String(lookId), input);
    refresh();
    revalidatePath(`/looks/${look.id}`);
    return { ok: true, updatedAt: look.updatedAt };
  } catch (e) { return fail('save', e); }
}
