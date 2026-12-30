/* /strategy: the active project's approved strategy, its draft changes, editing, regenerating and the version
   history. Before the first approval the strategy is onboarding step 6, in the onboarding frame. */
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StrategyView } from '@/components/StrategyView';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { projectProgress } from '@/server/repositories/projects';
import { getActiveProject } from '@/server/services/activeProject';
import { loadStrategy } from '@/server/services/strategy';
import { toStrategyProps } from '@/server/services/strategyProps';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('strategy.title') };
}

export default async function StrategyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireUser();
  const [locale, project, sp] = await Promise.all([getLocale(), getActiveProject(ctx), searchParams]);
  const L = translator(locale);
  if (!project) {
    return (
      <div className="page narrow">
        <h1>{L('strategy.h1')}</h1>
        <div className="empty"><div className="empty-art" aria-hidden="true" /><p className="muted">{L('strategy.noProject')}</p>
          <Link className="btn primary" href="/onboarding/new">{L('dash.start')}</Link></div>
      </div>
    );
  }
  if (!project.onboarded) {
    return (
      <div className="page narrow">
        <h1>{L('strategy.h1')}</h1>
        <div className="callout warn">{L('strategy.notOnboarded')}</div>
        <Link className="btn primary" href={`/onboarding/${project.id}`}>{L('strategy.continueSetup')}</Link>
      </div>
    );
  }
  const [state, progress] = await Promise.all([loadStrategy(ctx, project.id), projectProgress(ctx.db, ctx.user.id, project.id)]);
  if (!state.approved) redirect(`/onboarding/${project.id}/6`);
  return <StrategyView key={state.job?.id ?? 'none'} {...toStrategyProps(state, locale, 'page', { justApproved: sp.approved === '1', savedProfile: sp.saved === '1', hasLooks: progress.looks > 0 })} />;
}
