'use server';
/* Reel server actions. The reels service does the work; every action verifies the user first and returns a small
   result the screen can translate. /api/v1/reels offers the same operations to a future native app. */
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { createReel, deleteReel, editReelItem, generateReelItems, patchReel, regenerateReelItem } from '@/server/services/reels';

export type ReelFail = { ok: false; error: 'generic' | 'invalid' | 'limit' | 'not_found' | 'conflict' };
const fail = (where: string, e: unknown): ReelFail => {
  if (e instanceof ZodError) return { ok: false, error: 'invalid' };
  if (e instanceof RepoError && e.code !== 'db') return { ok: false, error: e.code };
  console.error(`[reels] ${where} failed:`, e instanceof RepoError ? e.code : e instanceof Error ? e.name : 'unknown');
  return { ok: false, error: 'generic' };
};

export async function createReelAction(projectId: string, input: unknown): Promise<{ ok: true; id: string; queued: boolean } | ReelFail> {
  const ctx = await requireUser();
  try {
    const { reel, queued } = await createReel(ctx, String(projectId), input, await getLocale());
    revalidatePath('/reels');
    return { ok: true, id: reel.id, queued };
  } catch (e) { return fail('create', e); }
}

export async function patchReelAction(reelId: string, patch: unknown): Promise<{ ok: true } | ReelFail> {
  const ctx = await requireUser();
  try { await patchReel(ctx, String(reelId), patch); return { ok: true }; } catch (e) { return fail('patch', e); }
}

export async function deleteReelAction(reelId: string): Promise<{ ok: true } | ReelFail> {
  const ctx = await requireUser();
  try { await deleteReel(ctx, String(reelId)); revalidatePath('/reels'); return { ok: true }; } catch (e) { return fail('delete', e); }
}

export async function generateReelAction(reelId: string, kind: unknown): Promise<{ ok: true; jobId: string } | ReelFail> {
  const ctx = await requireUser();
  try { const job = await generateReelItems(ctx, String(reelId), { kind }); return { ok: true, jobId: job.id }; } catch (e) { return fail('generate', e); }
}

export async function regenerateReelItemAction(reelId: string, itemId: string): Promise<{ ok: true; jobId: string } | ReelFail> {
  const ctx = await requireUser();
  try { const job = await regenerateReelItem(ctx, String(reelId), String(itemId)); return { ok: true, jobId: job.id }; } catch (e) { return fail('regenerate', e); }
}

export async function editReelItemAction(reelId: string, itemId: string, patch: unknown): Promise<{ ok: true } | ReelFail> {
  const ctx = await requireUser();
  try { await editReelItem(ctx, String(reelId), String(itemId), patch); return { ok: true }; } catch (e) { return fail('edit', e); }
}
