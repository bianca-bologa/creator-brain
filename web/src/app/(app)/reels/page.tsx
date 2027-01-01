/* /reels: the active project's reels (Part 3, the Reel Content Generator). */
import type { Metadata } from 'next';
import Link from 'next/link';
import { ReelList } from '@/components/reels/ReelList';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getActiveProject } from '@/server/services/activeProject';
import { loadReelList } from '@/server/services/reels';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('nav.reels') };
}

export default async function ReelsPage() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  const L = translator(locale);
  if (!project) {
    return (
      <div className="page narrow">
        <h1>{L('nav.reels')}</h1>
        <div className="empty"><div className="empty-art" aria-hidden="true" /><p className="muted">{L('reels.noProject')}</p>
          <Link className="btn primary" href="/onboarding/new">{L('dash.start')}</Link></div>
      </div>
    );
  }
  return <ReelList locale={locale} items={await loadReelList(ctx, project.id)} />;
}
