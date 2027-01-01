/* /reels/[id]: one reel's hooks and descriptions. A missing or foreign reel is a 404 (RLS and the repositories make
   both look the same). Finished AI jobs are applied while loading. */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReelView, type ReelData } from '@/components/reels/ReelView';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { loadReel } from '@/server/services/reels';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('nav.reels') };
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ queued?: string }> }) {
  const ctx = await requireUser();
  const [{ id }, sp, locale] = await Promise.all([params, searchParams, getLocale()]);
  const st = await loadReel(ctx, id).catch((e: unknown) => {
    if (e instanceof RepoError && e.code === 'not_found') notFound();
    throw e;
  });
  const ref = (j: { id: string; status: string } | null) => (j ? { id: j.id, failed: j.status === 'error' } : null);
  const data: ReelData = {
    reel: st.reel,
    items: st.items,
    jobs: { hooks: ref(st.jobs.hooks), descriptions: ref(st.jobs.descriptions) },
    itemJobs: Object.fromEntries(Object.entries(st.itemJobs).map(([k, j]) => [k, ref(j)!])),
    applyFailed: st.applyFailed,
    strategyApproved: st.strategyApproved,
    notQueued: sp.queued === '0' && !st.items.length && !st.jobs.hooks && !st.jobs.descriptions,
  };
  return <ReelView key={st.reel.id} locale={locale} data={data} />;
}
