'use server';
/* Content Studio server actions. The content services do the work; every action verifies the user first and returns
   a small result the screen can translate. /api/v1/content offers the same operations to a future native app. */
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import {
  confirmUpload, createOrResumeDraft, deleteContent, patchContent, prepareUploads, removeMedia, reorderMedia, submitStory, withUrls,
  type MediaItem, type UploadTicket,
} from '@/server/services/content';
import { editGenerated, regenerate, runAngles, startGenerate } from '@/server/services/contentAi';
import { exportSources, recordExport, type ExportSource } from '@/server/services/editor';
import { confirmReplace, prepareReplace, setSlidePhoto, type PhotoState } from '@/server/services/replace';

export type ContentFail = { ok: false; error: 'generic' | 'invalid' | 'limit' | 'not_found' | 'conflict' };
const fail = (where: string, e: unknown): ContentFail => {
  if (e instanceof ZodError) return { ok: false, error: 'invalid' };
  if (e instanceof RepoError && e.code !== 'db') return { ok: false, error: e.code };
  console.error(`[content] ${where} failed:`, e instanceof RepoError ? e.code : e instanceof Error ? e.name : 'unknown');
  return { ok: false, error: 'generic' };
};
const refresh = () => { revalidatePath('/studio'); revalidatePath('/'); };

export async function createContentAction(projectId: string, format: string): Promise<{ ok: true; id: string } | ContentFail> {
  const ctx = await requireUser();
  try {
    /* No revalidation here: the new-content screen changes its address to /studio/<id>/media without navigating, and
       a revalidation would re-render that route and drop the uploads in progress. Studio pages are dynamic anyway. */
    const c = await createOrResumeDraft(ctx, String(projectId), { format: String(format) }, await getLocale());
    return { ok: true, id: c.id };
  } catch (e) { return fail('create', e); }
}

export async function patchContentAction(contentId: string, patch: unknown): Promise<{ ok: true } | ContentFail> {
  const ctx = await requireUser();
  try { await patchContent(ctx, String(contentId), patch); return { ok: true }; } catch (e) { return fail('patch', e); }
}

export async function submitStoryAction(contentId: string): Promise<{ ok: true } | ContentFail> {
  const ctx = await requireUser();
  try { await submitStory(ctx, String(contentId)); refresh(); return { ok: true }; } catch (e) { return fail('story', e); }
}

export async function prepareUploadsAction(contentId: string, files: unknown): Promise<{ ok: true; tickets: UploadTicket[]; apiKey: string } | ContentFail> {
  const ctx = await requireUser();
  try { return { ok: true, ...(await prepareUploads(ctx, String(contentId), { files })) }; } catch (e) { return fail('prepare upload', e); }
}

export async function confirmUploadAction(contentId: string, file: unknown): Promise<{ ok: true; media: MediaItem } | ContentFail> {
  const ctx = await requireUser();
  try {
    const m = await confirmUpload(ctx, String(contentId), file);
    const [item] = await withUrls(ctx, [m]);
    return { ok: true, media: item! };
  } catch (e) { return fail('confirm upload', e); }
}

export async function removeMediaAction(contentId: string, mediaId: string): Promise<{ ok: true } | ContentFail> {
  const ctx = await requireUser();
  try { await removeMedia(ctx, String(contentId), String(mediaId)); return { ok: true }; } catch (e) { return fail('remove media', e); }
}

export async function reorderMediaAction(contentId: string, ids: unknown): Promise<{ ok: true } | ContentFail> {
  const ctx = await requireUser();
  try { await reorderMedia(ctx, String(contentId), { ids }); return { ok: true }; } catch (e) { return fail('reorder', e); }
}

export async function deleteContentAction(contentId: string): Promise<{ ok: true } | ContentFail> {
  const ctx = await requireUser();
  try { await deleteContent(ctx, String(contentId)); refresh(); return { ok: true }; } catch (e) { return fail('delete', e); }
}

export type AnglesStepResult = { ok: true; stage: 'ready' } | { ok: true; stage: 'analysis' | 'angles'; jobId: string; status: string };

export async function runAnglesAction(contentId: string, opts: unknown = {}): Promise<AnglesStepResult | ContentFail> {
  const ctx = await requireUser();
  try {
    const s = await runAngles(ctx, String(contentId), opts, await getLocale());
    return s.stage === 'ready' ? { ok: true, stage: 'ready' } : { ok: true, stage: s.stage, jobId: s.job.id, status: s.job.status };
  } catch (e) { return fail('angles', e); }
}

export async function startGenerateAction(contentId: string, run: unknown): Promise<{ ok: true; jobId: string } | ContentFail> {
  const ctx = await requireUser();
  try { const job = await startGenerate(ctx, String(contentId), run, await getLocale()); return { ok: true, jobId: job.id }; } catch (e) { return fail('generate', e); }
}

export async function regenerateAction(contentId: string): Promise<{ ok: true; jobId: string } | ContentFail> {
  const ctx = await requireUser();
  try { const job = await regenerate(ctx, String(contentId), await getLocale()); return { ok: true, jobId: job.id }; } catch (e) { return fail('regenerate', e); }
}

export async function editGeneratedAction(contentId: string, edit: unknown): Promise<{ ok: true } | ContentFail> {
  const ctx = await requireUser();
  try { await editGenerated(ctx, String(contentId), edit); return { ok: true }; } catch (e) { return fail('edit', e); }
}

/** Fresh signed URLs of the original photos, right before an export. */
export async function exportSourcesAction(contentId: string): Promise<{ ok: true; sources: ExportSource[] } | ContentFail> {
  const ctx = await requireUser();
  try { return { ok: true, sources: await exportSources(ctx, String(contentId)) }; } catch (e) { return fail('export sources', e); }
}

/** After a download or share: the post is marked exported (the Studio list shows it). No revalidation: it would
   re-render the export screen and re-sign its photo URLs, and the Studio pages are dynamic anyway. */
export async function recordExportAction(contentId: string): Promise<{ ok: true; exportedAt: string } | ContentFail> {
  const ctx = await requireUser();
  try { const c = await recordExport(ctx, String(contentId)); return { ok: true, exportedAt: c.exportedAt ?? new Date().toISOString() }; } catch (e) { return fail('record export', e); }
}

export type { PhotoState };

/** A slide shows another photo of the post (the two slides swap photos). */
export async function setSlidePhotoAction(contentId: string, slideId: string, mediaId: string): Promise<{ ok: true; state: PhotoState } | ContentFail> {
  const ctx = await requireUser();
  try { return { ok: true, state: await setSlidePhoto(ctx, String(contentId), { slideId, mediaId }) }; } catch (e) { return fail('slide photo', e); }
}

/** A signed upload URL for a photo that replaces one of the post's photos, or one slide's photo. */
export async function prepareReplaceAction(contentId: string, target: unknown, file: unknown): Promise<{ ok: true; ticket: UploadTicket; apiKey: string } | ContentFail> {
  const ctx = await requireUser();
  try { return { ok: true, ...(await prepareReplace(ctx, String(contentId), { target, file })) }; } catch (e) { return fail('prepare replace', e); }
}

/** Records the replacement after its upload; the old photo's files are removed. */
export async function confirmReplaceAction(contentId: string, target: unknown, upload: unknown): Promise<{ ok: true; state: PhotoState } | ContentFail> {
  const ctx = await requireUser();
  try { return { ok: true, state: await confirmReplace(ctx, String(contentId), { target, upload }) }; } catch (e) { return fail('confirm replace', e); }
}
