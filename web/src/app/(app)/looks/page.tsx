/* /looks: the active project's looks and the starter looks. */
import type { Metadata } from 'next';
import Link from 'next/link';
import { LooksList } from '@/components/looks/LooksList';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getActiveProject } from '@/server/services/activeProject';
import { loadLooks } from '@/server/services/looks';
import { toLookData } from './lookData';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('look.plural') };
}

export default async function LooksPage() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  const L = translator(locale);
  if (!project) {
    return (
      <div className="page narrow">
        <h1>{L('look.plural')}</h1>
        <div className="empty"><div className="empty-art" aria-hidden="true" /><p className="muted">{L('look.noProject')}</p>
          <Link className="btn primary" href="/onboarding/new">{L('dash.start')}</Link></div>
      </div>
    );
  }
  const page = await loadLooks(ctx, project.id);
  return <LooksList locale={locale} projectId={project.id} looks={page.looks.map(toLookData)} defaultLookId={page.defaultLookId} usage={page.usage} />;
}
