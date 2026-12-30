/* Builds SlidesData for the editor, preview and export pages. A post without generated slides goes back to the
   content step (which itself sends an earlier post to the right step). */
import 'server-only';
import { redirect } from 'next/navigation';
import type { SlidesData } from '@/components/studio/slidesData';
import type { AuthedContext } from '@/server/auth/session';
import { resumeInfoOf } from '@/server/services/content';
import { loadEditor } from '@/server/services/editor';
import { notFoundOnMissing } from './post';

export async function slidesData(ctx: AuthedContext, id: string): Promise<SlidesData> {
  const st = await loadEditor(ctx, id).catch(notFoundOnMissing);
  const c = st.content;
  if (!st.generated.slides.length) redirect(`/studio/${c.id}/content`);
  const g = st.generated;
  return {
    post: resumeInfoOf(c, st.media.length),
    title: c.title,
    format: c.format,
    lang: c.lang,
    slides: g.slides,
    photos: Object.fromEntries(st.media.map((m) => [m.id, { url: m.previewUrl ?? m.url, video: m.kind === 'video' }])),
    look: { id: st.look.id, name: st.look.name, style: st.look.style },
    looks: st.looks,
    creatorName: st.creatorName,
    caption: (g.captions.find((x) => x.selected) ?? g.captions[0])?.text ?? '',
    cta: (g.ctas.find((x) => x.selected) ?? g.ctas[0])?.text ?? '',
    hashtags: c.hashtags,
    exportedAt: c.exportedAt,
    mediaChanged: st.mediaChanged,
  };
}

/** ?slide=3 -> index 2, clamped to the slides; anything else -> 0. */
export function slideIndex(v: string | string[] | undefined, n: number): number {
  const i = Number.parseInt(Array.isArray(v) ? v[0] ?? '' : v ?? '', 10);
  return Number.isFinite(i) && i >= 1 ? Math.min(n - 1, i - 1) : 0;
}
