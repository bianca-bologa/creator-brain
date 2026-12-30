/* /studio: the active project's posts (prototype Views.studio). */
import type { Metadata } from 'next';
import Link from 'next/link';
import { StudioList } from '@/components/studio/StudioList';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getActiveProject } from '@/server/services/activeProject';
import { loadStudio } from '@/server/services/content';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('nav.studio') };
}

export default async function StudioPage() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  const L = translator(locale);
  if (!project) {
    return (
      <div className="page narrow">
        <h1>{L('nav.studio')}</h1>
        <div className="empty"><div className="empty-art" aria-hidden="true" /><p className="muted">{L('studio.noProject')}</p>
          <Link className="btn primary" href="/onboarding/new">{L('dash.start')}</Link></div>
      </div>
    );
  }
  return <StudioList locale={locale} items={await loadStudio(ctx, project.id)} />;
}
