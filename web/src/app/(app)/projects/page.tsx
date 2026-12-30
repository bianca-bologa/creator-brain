import type { Metadata } from 'next';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { listProjects } from '@/server/repositories/projects';
import { ProjectList } from '../ProjectList';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('nav.projects') };
}

export default async function Projects() {
  const { db, user } = await requireUser();
  const [locale, projects] = await Promise.all([getLocale(), listProjects(db, user.id)]);
  const L = translator(locale);
  return (
    <div className="page">
      <div className="page-head"><div><h1>{L('nav.projects')}</h1><p className="lede">{L('projects.lede')}</p></div></div>
      <ProjectList projects={projects} locale={locale} />
    </div>
  );
}
