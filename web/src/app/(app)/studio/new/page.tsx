/* /studio/new: "Create new content". The post is created with the first upload, so opening this page and leaving
   does not leave an empty post behind. */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { MediaStep } from '@/components/studio/MediaStep';
import { translator } from '@/i18n';
import { DEFAULT_FORMAT } from '@/lib/content';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getActiveProject } from '@/server/services/activeProject';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('new.title') };
}

export default async function Page() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  if (!project) redirect('/studio');
  return <MediaStep locale={locale} projectId={project.id} post={null} initialFormat={DEFAULT_FORMAT} initialMedia={[]} />;
}
