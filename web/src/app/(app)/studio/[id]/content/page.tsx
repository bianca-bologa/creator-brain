/* /studio/[id]/content: the generated content, editable. */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { GeneratedView, type GeneratedData } from '@/components/studio/GeneratedView';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { resumeInfoOf } from '@/server/services/content';
import { loadGenerated } from '@/server/services/contentAi';
import { notFoundOnMissing } from '../post';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('gen.h1') };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const st = await loadGenerated(ctx, id).catch(notFoundOnMissing);
  const c = st.content;
  if (!c.chosenAngle && !c.generatedAt && !st.job) redirect(`/studio/${c.id}/${c.story.story.trim() ? 'angles' : 'story'}`);
  const data: GeneratedData = {
    post: resumeInfoOf(c, st.media.length),
    format: c.format,
    angleName: c.chosenAngle?.name ?? null,
    lang: c.lang,
    generated: st.generated,
    job: st.job ? { id: st.job.id, failed: st.job.status === 'error' } : null,
    look: { name: st.look.name, style: st.look.style },
    photos: Object.fromEntries(st.media.map((m) => [m.id, { url: m.previewUrl ?? m.url, video: m.kind === 'video' }])),
    videos: st.media.filter((m) => m.kind === 'video').length,
    keywords: c.keywords,
    hashtags: c.hashtags,
    mediaChanged: st.mediaChanged,
    applyFailed: st.applyFailed,
  };
  /* The screen keeps edits in local state; a newly applied result (or a new job) starts it fresh. */
  return <GeneratedView key={`${c.id}:${c.generateJobId ?? ''}:${st.job?.id ?? ''}`} locale={locale} data={data} />;
}
