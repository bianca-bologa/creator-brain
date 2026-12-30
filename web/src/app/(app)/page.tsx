import type { Metadata } from 'next';
import Link from 'next/link';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { listProjects } from '@/server/repositories/projects';
import { ProjectList } from './ProjectList';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('dash.title') };
}

export default async function Home() {
  const { db, user } = await requireUser();
  const [locale, projects] = await Promise.all([getLocale(), listProjects(db, user.id)]);
  const L = translator(locale);
  if (!projects.length) {
    return (
      <div className="page narrow">
        <h1 className="sr-only">{L('dash.title')}</h1>
        <div className="empty">
          <div className="empty-art" aria-hidden="true" />
          <h2>{L('dash.emptyTitle')}</h2>
          <p className="muted">{L('dash.emptyText')}</p>
          <Link className="btn primary large" href="/projects/new">{L('dash.start')}</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{L('dash.title')}</h1><p className="lede">{L('dash.lede')}</p></div>
      </div>
      <h2 className="h3">{L('dash.yourProjects')}</h2>
      <ProjectList projects={projects} locale={locale} />
    </div>
  );
}
