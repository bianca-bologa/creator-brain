/* The editor, preview and export on the server (prd.md section 6). Every screen draws in the browser with the shared
   renderer; the server provides the post, its slides with their own style changes, the project's looks, and
   short-lived signed URLs: previews (small, orientation applied) for editing, ORIGINALS for export. Originals are
   never modified and never copied; exports are new files made in the browser. */
import 'server-only';
import { isImageType } from '@/lib/content';
import type { AuthedContext } from '../auth/session';
import { RepoError } from '../repositories/errors';
import { getProject } from '../repositories/projects';
import { getContent, listGenerated, listMedia, markExported, type ContentView } from '../repositories/content';
import { signedUrls } from '../storage';
import { lookContext, type LookChoice } from './content';
import { loadGenerated, type GeneratedState } from './contentAi';

export type EditorState = GeneratedState & { looks: LookChoice[]; creatorName: string };

/** Everything the editor, preview and export screens need (a finished generate job is applied first). */
export async function loadEditor(ctx: AuthedContext, contentId: string): Promise<EditorState> {
  const st = await loadGenerated(ctx, contentId);
  const [lc, project] = await Promise.all([lookContext(ctx, st.content.projectId), getProject(ctx.db, ctx.user.id, st.content.projectId)]);
  return { ...st, looks: lc.looks, creatorName: project.creator_name };
}

export type ExportSource = { slideId: string; position: number; url: string | null; video: boolean };

/**
 * Fresh signed URLs of the ORIGINAL photo of every slide, asked for right before exporting (a page left open for
 * hours would hold expired ones). A slide whose photo was removed, or a video, has no URL.
 */
export async function exportSources(ctx: AuthedContext, contentId: string): Promise<ExportSource[]> {
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  const [media, g] = await Promise.all([listMedia(ctx.db, ctx.user.id, c.id), listGenerated(ctx.db, ctx.user.id, c.id)]);
  if (!g.slides.length) throw new RepoError('conflict', 'nothing to export');
  const byId = new Map(media.map((m) => [m.id, m]));
  const paths = g.slides.flatMap((s) => { const m = s.mediaId ? byId.get(s.mediaId) : undefined; return m && m.kind === 'image' && isImageType(m.mimeType) ? [m.storagePath] : []; });
  const urls = await signedUrls(ctx.db, paths);
  return g.slides.map((s) => {
    const m = s.mediaId ? byId.get(s.mediaId) : undefined;
    const ok = m && m.kind === 'image' && isImageType(m.mimeType);
    return { slideId: s.id, position: s.position, url: ok ? urls[m.storagePath] ?? null : null, video: m?.kind === 'video' };
  });
}

/** Records a finished export (status "exported" and the time); the post stays editable. */
export async function recordExport(ctx: AuthedContext, contentId: string): Promise<ContentView> {
  const c = await getContent(ctx.db, ctx.user.id, contentId);
  if (!c.generatedAt) throw new RepoError('conflict', 'nothing to export');
  return markExported(ctx.db, ctx.user.id, c.id);
}
