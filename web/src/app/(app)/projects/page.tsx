import type { Metadata } from 'next';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { listProjects } from '@/server/repositories/projects';
import { getActiveProject } from '@/server/services/activeProject';
import { ProjectList } from '../ProjectList';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('nav.projects') };
}

export default async function Projects() {
  const ctx = await requireUser();
  const [locale, projects, active] = await Promise.all([getLocale(), listProjects(ctx.db, ctx.user.id), getActiveProject(ctx)]);
  const L = translator(locale);
  return (
    <div className="page">
      <div className="page-head"><div><h1>{L('nav.projects')}</h1><p className="lede">{L('projects.lede')}</p></div></div>
      <ProjectList projects={projects} locale={locale} activeId={active?.id ?? null} />
    </div>
  );
}
