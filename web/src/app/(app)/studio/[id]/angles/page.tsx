/* /studio/[id]/angles: photo analysis, angles, the choice of angle and look. */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AnglesStep, type AnglesData } from '@/components/studio/AnglesStep';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { resumeInfoOf } from '@/server/services/content';
import { loadAngles } from '@/server/services/contentAi';
import { notFoundOnMissing } from '../post';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('angles.title') };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const st = await loadAngles(ctx, id).catch(notFoundOnMissing);
  const c = st.content;
  if (!c.story.story.trim()) redirect(`/studio/${c.id}/story`);
  const names = new Map(st.media.map((m, i) => [m.id, m.name || String(i + 1)]));
  const data: AnglesData = {
    post: resumeInfoOf(c, st.media.length),
    angles: c.angles,
    chosenId: c.chosenAngle?.id ?? null,
    job: st.job ? { id: st.job.id, stage: st.job.stage, failed: st.job.status === 'error' } : null,
    looks: st.looks.looks.map((l) => ({ id: l.id, name: l.name })),
    lookId: c.lookId ?? st.looks.defaultLookId,
    suggestedOrder: st.suggestedOrder ? { ids: st.suggestedOrder, names: st.suggestedOrder.map((x) => names.get(x) ?? '') } : null,
    strategyApproved: st.strategyApproved,
    photos: st.media.filter((m) => m.kind === 'image').length,
  };
  return <AnglesStep key={c.id} locale={locale} data={data} />;
}
