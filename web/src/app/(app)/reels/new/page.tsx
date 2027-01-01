/* /reels/new: the brief for a new reel in the active project. Needs no onboarding, strategy, look or photo; the
   audience is prefilled from the project when it has one. */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { NewReel } from '@/components/reels/NewReel';
import { translator } from '@/i18n';
import { audienceHint } from '@/lib/reels';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getActiveProject } from '@/server/services/activeProject';
import { approvedStrategy } from '@/server/services/strategy';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('reels.new.h1') };
}

export default async function Page() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  if (!project) redirect('/reels');
  const strat = await approvedStrategy(ctx, project.id);
  return <NewReel locale={locale} projectId={project.id} audience={audienceHint(project.audience)} strategyApproved={!!strat.approved} />;
}
