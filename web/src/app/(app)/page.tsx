/* Dashboard for the active project (prototype Views.dashboard): setup checklist, recent content, the approved
   strategy (positioning line and pillars with their shares) and looks. With no project yet: the first-project start. */
import type { Metadata } from 'next';
import Link from 'next/link';
import { LookStrip } from '@/components/looks/LookStrip';
import { Md } from '@/components/Md';
import { Meter } from '@/components/Meter';
import { translator } from '@/i18n';
import { editedAgo, statusLabel, titleOf } from '@/components/studio/labels';
import { resumeHref } from '@/lib/content';
import { resumeStep } from '@/lib/onboarding';
import { positioningLine } from '@/lib/strategy';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { loadStudio } from '@/server/services/content';
import { projectProgress } from '@/server/repositories/projects';
import { getActiveProject } from '@/server/services/activeProject';
import { loadLooks } from '@/server/services/looks';
import { approvedStrategy } from '@/server/services/strategy';
import { toLookData } from './looks/lookData';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('dash.title') };
}

export default async function Home() {
  const ctx = await requireUser();
  const [locale, project] = await Promise.all([getLocale(), getActiveProject(ctx)]);
  const L = translator(locale);
  if (!project) {
    return (
      <div className="page narrow">
        <h1 className="sr-only">{L('dash.title')}</h1>
        <div className="empty">
          <div className="empty-art" aria-hidden="true" />
          <h2>{L('dash.emptyTitle')}</h2>
          <p className="muted">{L('dash.emptyText')}</p>
          <Link className="btn primary large" href="/onboarding/new">{L('dash.start')}</Link>
        </div>
      </div>
    );
  }
  const [{ approved, hasDraft }, progress, looks, recent] = await Promise.all([
    approvedStrategy(ctx, project.id), projectProgress(ctx.db, ctx.user.id, project.id), loadLooks(ctx, project.id), loadStudio(ctx, project.id, 3),
  ]);
  const onb = `/onboarding/${project.id}`;
  const steps: [string, boolean, string][] = [
    [L('dash.step.profile'), project.onboarded, project.onboarded ? `${onb}/2` : onb],
    [L(approved || !project.onboarded ? 'dash.step.strategy' : 'dash.step.strategyReview'), !!approved, project.onboarded ? `${onb}/6` : onb],
    [L('dash.step.look'), progress.looks > 0, '/looks/starters'],
    [L('dash.step.content'), progress.generated > 0, '/studio/new'],
  ];
  const done = steps.filter((s) => s[1]).length;
  const followers = project.followers == null ? L('common.followersUnknown') : L('common.followers', { n: project.followers });
  const pillars = approved?.doc.pillars.pillars ?? [];
  return (
    <div className="page">
      <header className="page-head">
        <div><p className="eyebrow">{L(`platform.${project.platform}`)} · {followers}</p><h1>{project.name}</h1></div>
        <Link className="btn primary large" href="/studio/new">{L('common.createContent')}</Link>
      </header>
      {!project.onboarded ? (
        <div className="callout warn" role="status">
          {L('dash.unfinished', { step: resumeStep(project, !!approved) })}
          <div className="row gap mt"><Link className="btn primary small" href={onb}>{L('dash.continueSetup')}</Link></div>
        </div>
      ) : null}
      {done < steps.length ? (
        <section className="card setup" aria-labelledby="setupH">
          <div className="row between"><h2 id="setupH" className="h3">{L('dash.finish')}</h2><span className="muted small">{L('dash.doneOf', { done, total: steps.length })}</span></div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label={L('dash.progress')}><Meter value={(done / steps.length) * 100} /></div>
          <ul className="checklist">
            {steps.map(([label, ok, href]) => (
              <li key={label} className={ok ? 'ok' : ''}>
                <span className="check" aria-hidden="true" />
                {ok ? <span>{label}</span> : <Link href={href}>{label}</Link>}
                <span className="sr-only"> ({L(ok ? 'dash.done' : 'dash.todo')})</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="grid-2">
        <section className="card" aria-labelledby="recentH">
          <div className="row between"><h2 id="recentH" className="h3">{L('dash.recent')}</h2><Link href="/studio" className="small">{L('dash.allContent')}</Link></div>
          {recent.length ? (
            <ul className="recent-list">
              {recent.map((c) => (
                <li key={c.id}>
                  <Link href={resumeHref(c)}>{titleOf(L, c.title)}</Link>
                  <span className="muted small">{statusLabel(L, c.status)} · {editedAgo(L, locale, c.updatedAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="muted">{L('dash.nothing')}</p>
              <Link className="btn small" href="/studio/new">{L('dash.firstPost')}</Link>
            </>
          )}
        </section>
        <section className="card" aria-labelledby="stratH">
          <div className="row between">
            <h2 id="stratH" className="h3">{L('dash.strategy')}</h2>
            {approved ? <Link href="/strategy" className="small">{L('dash.openV', { v: approved.version })}</Link>
              : project.onboarded ? <Link href={`${onb}/6`} className="small">{L('dash.review')}</Link> : null}
          </div>
          {approved ? (
            <>
              <div className="prose small-prose"><Md text={positioningLine(approved.doc)} /></div>
              <h3 className="h4">{L('common.pillars')}</h3>
              <ul className="pillars">
                {pillars.map((x) => <li key={x.name}><Meter value={x.share} /><span>{x.name}</span><span className="muted small">{x.share}%</span></li>)}
              </ul>
            </>
          ) : project.onboarded ? (
            <>
              <p className="muted">{L(hasDraft ? 'dash.notApproved' : 'dash.strategyPending')}</p>
              <Link className="btn small primary" href={`${onb}/6`}>{L('dash.reviewStrategy')}</Link>
            </>
          ) : (
            <>
              <p className="muted">{L('strategy.notOnboarded')}</p>
              <Link className="btn small" href={onb}>{L('dash.continueSetup')}</Link>
            </>
          )}
        </section>
      </div>
      <section className="card" aria-labelledby="dsH">
        <div className="row between"><h2 id="dsH" className="h3">{L('look.plural')}</h2><Link href="/looks" className="small">{L('dash.manage')}</Link></div>
        {looks.looks.length ? <LookStrip locale={locale} looks={looks.looks.slice(0, 12).map(toLookData)} defaultLookId={looks.defaultLookId} /> : (
          <>
            <p className="muted">{L('dash.noLook')}</p>
            <Link className="btn small" href="/looks">{L('dash.createLook')}</Link>
          </>
        )}
      </section>
    </div>
  );
}
