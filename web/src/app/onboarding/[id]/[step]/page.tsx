/* Onboarding steps 1-5 (forms) and step 6 (the first strategy draft, in the same frame). */
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { translator } from '@/i18n';
import { isFormStep, valuesFromProject } from '@/lib/onboarding';
import { requireUser } from '@/server/auth/session';
import { getLocale, getTheme } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { getProject } from '@/server/repositories/projects';
import { loadFollowups } from '@/server/services/onboarding';
import { approvedStrategy, loadStrategy } from '@/server/services/strategy';
import { StrategyView } from '@/components/StrategyView';
import { ObFrame } from '../../ObFrame';
import { StepForm } from './StepForm.client';
import { toStrategyProps } from '@/server/services/strategyProps';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('ob.title') };
}

const notFoundOnMissing = (e: unknown): never => { if (e instanceof RepoError && e.code === 'not_found') notFound(); throw e; };

export default async function Step({ params }: { params: Promise<{ id: string; step: string }> }) {
  const ctx = await requireUser();
  const { id, step: raw } = await params;
  const step = Number(raw);
  if (!(isFormStep(step) || step === 6)) notFound();
  const [locale, theme] = await Promise.all([getLocale(), getTheme()]);

  if (step === 6) {
    const state = await loadStrategy(ctx, id).catch(notFoundOnMissing);
    if (state.approved) redirect('/strategy');
    if (!state.project.onboarded) redirect(`/onboarding/${state.project.id}`);
    return (
      <ObFrame locale={locale} theme={theme} project={state.project} step={6} hasApproved={false} wide>
        <StrategyView key={state.job?.id ?? 'none'} {...toStrategyProps(state, locale, 'onboarding', {})} />
      </ObFrame>
    );
  }

  const project = step === 5 ? null : await getProject(ctx.db, ctx.user.id, id).catch(notFoundOnMissing);
  const fu = step === 5 ? await loadFollowups(ctx, id).catch(notFoundOnMissing) : null;
  const p = project ?? fu!.project;
  /* Steps not reached yet are not skipped to: go to the furthest one. */
  if (step > Math.max(p.onboarding_step, 1)) redirect(`/onboarding/${p.id}/${Math.min(5, p.onboarding_step)}`);
  const { approved } = await approvedStrategy(ctx, p.id);
  return (
    <ObFrame locale={locale} theme={theme} project={p} step={step} hasApproved={!!approved}>
      <StepForm locale={locale} step={step} projectId={p.id} initial={valuesFromProject(p)} followers={p.followers} editing={p.onboarded}
        followups={fu ? { items: fu.followups, jobId: fu.job?.id ?? null, appliedJobId: fu.project.followups_job_id, jobFailed: fu.job?.status === 'error' } : undefined} />
    </ObFrame>
  );
}
