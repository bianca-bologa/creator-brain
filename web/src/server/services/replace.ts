/* Replacing a photo without starting over (Content Studio, editor, preview).
   - setSlidePhoto: a slide shows another photo of the same post. In a carousel every photo sits on one slide, so this
     swaps: slides that showed the chosen photo get this slide's old one, and the two photos swap places in the list,
     so the slides still match the photos in order. Text, role and style overrides stay on their slides.
   - prepareReplace / confirmReplace: a newly uploaded photo replaces one of the post's photos (every slide showing it
     follows), or the photo of one slide. The upload goes through the same signed-upload and check as any upload
     (paths chosen by the server, <user>/<project>/<post>/<media id>.<ext>). A replacement is a new media row at the
     old one's place: its analysis is empty, so the next AI step analyses it again (nothing runs by itself). The old
     row and its files are removed; files are only ever removed at paths of this post (isOwnMediaPath).
     When one slide's photo is also shown by another slide, the upload is added as a new photo for that slide only.
   Ownership: every row is read through the repositories (user_id filter on top of RLS), a photo must belong to the
   post, and the composite foreign keys refuse another user's rows. */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { MAX_MEDIA, isOwnMediaPath, originalPath, previewPath } from '@/lib/content';
import type { AuthedContext } from '../auth/session';
import { RepoError } from '../repositories/errors';
import {
  deleteMediaRow, insertMedia, listGenerated, listMedia, setMediaAnalysis, setMediaPosition, setSlidesMedia, type ContentView, type MediaView,
} from '../repositories/content';
import { removeObjects, signedUploadUrl } from '../storage';
import { supabaseEnv } from '../env';
import { ReplaceConfirm, ReplacePrepare, SlidePhoto, type ReplaceTarget } from '../validation/content';
import { loadPost, verifyUpload, withUrls, type MediaItem, type UploadTicket } from './content';

/** What the screens need after a change: which photo each slide shows, and the post's photos with signed URLs. */
export type PhotoState = { slides: { id: string; mediaId: string | null }[]; media: MediaItem[] };

async function photoState(ctx: AuthedContext, contentId: string): Promise<PhotoState> {
  const [media, g] = await Promise.all([listMedia(ctx.db, ctx.user.id, contentId), listGenerated(ctx.db, ctx.user.id, contentId)]);
  return { slides: g.slides.map((s) => ({ id: s.id, mediaId: s.mediaId })), media: await withUrls(ctx, media) };
}

/** Shows another photo of the same post on a slide (see the swap above). Only photos, not videos. */
export async function setSlidePhoto(ctx: AuthedContext, contentId: string, input: unknown): Promise<PhotoState> {
  const { slideId, mediaId } = SlidePhoto.parse(input);
  const { content, media } = await loadPost(ctx, contentId);
  const chosen = media.find((m) => m.id === mediaId);
  if (!chosen || chosen.kind !== 'image') throw new RepoError('not_found', 'photo');
  const { slides } = await listGenerated(ctx.db, ctx.user.id, content.id);
  const slide = slides.find((s) => s.id === slideId);
  if (!slide) throw new RepoError('not_found', 'slide');
  if (slide.mediaId === chosen.id) return photoState(ctx, content.id);
  const old = slide.mediaId ? media.find((m) => m.id === slide.mediaId) : undefined;
  await setSlidesMedia(ctx.db, ctx.user.id, content.id, [slide.id], chosen.id);
  if (old) {
    const others = slides.filter((s) => s.id !== slide.id && s.mediaId === chosen.id).map((s) => s.id);
    await setSlidesMedia(ctx.db, ctx.user.id, content.id, others, old.id);
    if (old.position !== chosen.position) {
      await setMediaPosition(ctx.db, ctx.user.id, content.id, old.id, chosen.position);
      await setMediaPosition(ctx.db, ctx.user.id, content.id, chosen.id, old.position);
    }
  }
  return photoState(ctx, content.id);
}

type Target = z.infer<typeof ReplaceTarget>;
type Plan = { mode: 'swap'; old: MediaView; slideIds: string[] } | { mode: 'add'; slideId: string };

/** Decides what an upload replaces, from the stored rows (never from the client). */
async function planFor(ctx: AuthedContext, content: ContentView, media: MediaView[], target: Target): Promise<Plan> {
  const { slides } = await listGenerated(ctx.db, ctx.user.id, content.id);
  if (target.kind === 'media') {
    const old = media.find((m) => m.id === target.mediaId);
    if (!old) throw new RepoError('not_found', 'photo');
    return { mode: 'swap', old, slideIds: slides.filter((s) => s.mediaId === old.id).map((s) => s.id) };
  }
  const slide = slides.find((s) => s.id === target.slideId);
  if (!slide) throw new RepoError('not_found', 'slide');
  const old = slide.mediaId ? media.find((m) => m.id === slide.mediaId) : undefined;
  if (old && slides.filter((s) => s.mediaId === old.id).length === 1) return { mode: 'swap', old, slideIds: [slide.id] };
  return { mode: 'add', slideId: slide.id };
}

/** A signed upload URL for a replacement photo. A replacement keeps the number of photos; an added one must fit. */
export async function prepareReplace(ctx: AuthedContext, contentId: string, input: unknown): Promise<{ ticket: UploadTicket; apiKey: string }> {
  const { target, file } = ReplacePrepare.parse(input);
  const { content, media } = await loadPost(ctx, contentId);
  const plan = await planFor(ctx, content, media, target);
  if (plan.mode === 'add' && media.length >= MAX_MEDIA) throw new RepoError('limit');
  const parts = { userId: ctx.user.id, projectId: content.projectId, contentId: content.id, mediaId: randomUUID() };
  const original = await signedUploadUrl(ctx.db, originalPath(parts, file.type));
  const preview = file.preview ? await signedUploadUrl(ctx.db, previewPath(parts)) : null;
  return { ticket: { mediaId: parts.mediaId, original: original.url, preview: preview?.url ?? null }, apiKey: supabaseEnv().key };
}

/**
 * Records a replacement photo after its upload: checks the stored file, puts the new row where the old photo was,
 * points the slides at it, then removes the old row and files. Normally the new row is added first; a post already at
 * the photo limit removes the old row first and puts it back if adding the new one fails. Confirming twice is safe.
 */
export async function confirmReplace(ctx: AuthedContext, contentId: string, input: unknown): Promise<PhotoState> {
  const { target, upload } = ReplaceConfirm.parse(input);
  const { content, media } = await loadPost(ctx, contentId);
  if (media.some((m) => m.id === upload.mediaId)) return photoState(ctx, content.id); // confirmed twice (a retry)
  const plan = await planFor(ctx, content, media, target);
  const v = await verifyUpload(ctx, content, upload);
  const uid = ctx.user.id;
  const dropNew = () => removeObjects(ctx.db, [v.storagePath, v.previewPath ?? '']).catch(() => undefined);
  /* A racing second confirm of the same upload fails its insert on the id; the first one recorded the file, so keep it. */
  const recorded = async () => (await listMedia(ctx.db, uid, content.id)).some((m) => m.id === v.mediaId);
  const row = (position: number) => ({
    id: v.mediaId, contentId: content.id, kind: 'image' as const, mimeType: upload.type, byteSize: v.byteSize,
    width: upload.width, height: upload.height, position, name: upload.name, storagePath: v.storagePath, previewPath: v.previewPath,
  });

  if (plan.mode === 'add') {
    if (media.length >= MAX_MEDIA) { await dropNew(); throw new RepoError('limit'); }
    try { await insertMedia(ctx.db, uid, row(media.reduce((m, x) => Math.max(m, x.position + 1), 0))); } catch (e) {
      if (await recorded()) return photoState(ctx, content.id);
      await dropNew(); throw e;
    }
    await setSlidesMedia(ctx.db, uid, content.id, [plan.slideId], v.mediaId);
    return photoState(ctx, content.id);
  }

  const { old, slideIds } = plan;
  if (media.length < MAX_MEDIA) {
    try { await insertMedia(ctx.db, uid, row(old.position)); } catch (e) {
      if (await recorded()) return photoState(ctx, content.id);
      await dropNew(); throw e;
    }
    await setSlidesMedia(ctx.db, uid, content.id, slideIds, v.mediaId);
    await deleteMediaRow(ctx.db, uid, content.id, old.id);
  } else {
    /* At the limit the new row only fits once the old one is gone (the limit trigger counts rows). */
    await deleteMediaRow(ctx.db, uid, content.id, old.id);
    try {
      await insertMedia(ctx.db, uid, row(old.position));
    } catch (e) {
      if (await recorded()) return photoState(ctx, content.id);
      await restore(ctx, content.id, old, slideIds);
      await dropNew();
      throw e;
    }
    await setSlidesMedia(ctx.db, uid, content.id, slideIds, v.mediaId);
  }
  const mine = { userId: uid, projectId: content.projectId, contentId: content.id };
  const stale = [old.storagePath, old.previewPath ?? ''].filter((p) => isOwnMediaPath(p, mine));
  try { await removeObjects(ctx.db, stale); } catch { console.error('[content] could not remove a replaced file; it is removed with the post'); }
  return photoState(ctx, content.id);
}

/** Puts a removed photo row back as it was (same id, files, place and analysis) and the slides that showed it. */
async function restore(ctx: AuthedContext, contentId: string, old: MediaView, slideIds: string[]): Promise<void> {
  try {
    await insertMedia(ctx.db, ctx.user.id, {
      id: old.id, contentId, kind: old.kind, mimeType: old.mimeType, byteSize: old.byteSize, width: old.width, height: old.height,
      position: old.position, name: old.name, storagePath: old.storagePath, previewPath: old.previewPath,
    });
    if (old.analysis) await setMediaAnalysis(ctx.db, ctx.user.id, contentId, old.id, old.analysis);
    await setSlidesMedia(ctx.db, ctx.user.id, contentId, slideIds, old.id);
  } catch { console.error('[content] could not put a photo back after a failed replacement'); }
}
