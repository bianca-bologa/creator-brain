/* /looks/starters: every starter look. */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { StartersPage } from '@/components/looks/LooksList';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getActiveProject } from '@/server/services/activeProject';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('look.starters') };
}

export default async function Page() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  if (!project) redirect('/looks');
  return <StartersPage locale={locale} projectId={project.id} />;
}
