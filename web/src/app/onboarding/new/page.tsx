/* "New project": resumes an unfinished onboarding if there is one (prototype #/onboarding/new), otherwise step 1 of
   a project that is created by the first autosave with a name. */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { translator } from '@/i18n';
import { valuesFromProject } from '@/lib/onboarding';
import { requireUser } from '@/server/auth/session';
import { getLocale, getTheme } from '@/server/preferences';
import { findUnfinishedProject } from '@/server/repositories/projects';
import { ObFrame } from '../ObFrame';
import { StepForm } from '../[id]/[step]/StepForm.client';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('ob.title') };
}

export default async function NewProject() {
  const { db, user } = await requireUser();
  const open = await findUnfinishedProject(db, user.id);
  if (open) redirect(`/onboarding/${open.id}`);
  const [locale, theme] = await Promise.all([getLocale(), getTheme()]);
  const initial = valuesFromProject(null);
  return (
    <ObFrame locale={locale} theme={theme} project={null} step={1} hasApproved={false}>
      <StepForm locale={locale} step={1} projectId={null} initial={initial} followers={null} editing={false} />
    </ObFrame>
  );
}
