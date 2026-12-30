'use client';
/* New content, step 3 (prototype Views.angles): the AI reads the photos (image analysis), then proposes angles
   grounded in the story and the approved strategy. The creator picks one (challenged ideas cannot be picked, but
   point at a stronger one), a look, and generates the content. Each AI step is a job on the creator's own computer;
   the page shows its state and moves on when it finishes. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { reorderMediaAction, runAnglesAction, startGenerateAction } from '@/app/actions/content';
import { AiJobStatus } from '@/components/AiJobStatus';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { ResumeInfo } from '@/lib/content';
import { jobLabels } from '@/lib/jobLabels';
import type { Angle } from '@/lib/contentViews';
import { useToast } from '../useToast';
import { FlowSteps } from './FlowSteps';
import { approachLabel, objectiveLabel } from './labels';

export type AnglesData = {
  post: ResumeInfo;
  angles: Angle[];
  chosenId: string | null;
  job: { id: string; stage: 'analysis' | 'angles'; failed: boolean } | null;
  looks: { id: string; name: string }[];
  lookId: string | null;
  suggestedOrder: { ids: string[]; names: string[] } | null;
  strategyApproved: boolean;
  photos: number;
};

type Run = { force?: boolean; retryAnalysis?: boolean; skipAnalysis?: boolean };

export function AnglesStep({ locale, data }: { locale: Locale; data: AnglesData }) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const { post, angles } = data;
  const [job, setJob] = useState(data.job);
  const [starting, setStarting] = useState(false);
  const [pick, setPick] = useState<string | null>(() => {
    const ok = angles.filter((a) => !a.weak);
    return ok.find((a) => a.id === data.chosenId)?.id ?? null;
  });
  const [lookId, setLookId] = useState<string>(data.lookId ?? data.looks[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [noPick, setNoPick] = useState(false);
  const auto = useRef(false);

  /* A refresh brings a new job (or none) from the server: show that one. */
  const [serverJob, setServerJob] = useState(data.job);
  if (serverJob !== data.job) { setServerJob(data.job); setJob(data.job); }

  const run = useCallback(async (opts: Run = {}) => {
    setStarting(true);
    const r = await runAnglesAction(post.id, opts).catch(() => null);
    setStarting(false);
    if (!r?.ok) { show(L('angles.err.start'), true); return; }
    if (r.stage === 'ready') { setJob(null); router.refresh(); return; }
    setJob({ id: r.jobId, stage: r.stage, failed: r.status === 'error' });
  }, [post.id, router, show, L]);

  /* First visit, or the story changed: start right away. */
  useEffect(() => {
    if (!auto.current && !angles.length && !data.job) { auto.current = true; void run(); }
  }, [angles.length, data.job, run]);

  const generate = async () => {
    if (!pick) { setNoPick(true); return; }
    if (post.generated && !window.confirm(L('angles.replaceConfirm'))) return;
    setBusy(true);
    const r = await startGenerateAction(post.id, { angleId: pick, lookId: lookId || null }).catch(() => null);
    if (!r?.ok) { setBusy(false); show(L('angles.err.generate'), true); return; }
    router.push(`/studio/${post.id}/content`);
  };

  const applyOrder = async () => {
    if (!data.suggestedOrder) return;
    const r = await reorderMediaAction(post.id, data.suggestedOrder.ids).catch(() => null);
    if (r?.ok) { show(L('angles.orderApplied')); router.refresh(); } else show(L('new.err.order'), true);
  };

  const labels = jobLabels(L);
  const waiting = !!job || (starting && !angles.length);
  const byId = new Map(angles.map((a) => [a.id, a]));

  return (
    <div className="page">
      <FlowSteps L={L} post={post} current="angles" />
      <header className="page-head">
        <div><h1>{L('angles.h1')}</h1><p className="muted">{L('angles.lede')}</p></div>
        {angles.length && !job ? <button type="button" className="btn ghost" onClick={() => void run({ force: true })} disabled={starting}>{L('angles.new')}</button> : null}
      </header>
      {!data.strategyApproved ? <div className="callout warn">{L('angles.noStrategy')} <Link href="/strategy">{L('dash.reviewStrategy')}</Link></div> : null}

      {waiting ? (
        <section className="card" aria-live="polite">
          <p className="muted">{job?.stage === 'analysis' ? L('angles.analysing', { n: data.photos }) : L('angles.loading')}</p>
          {job ? (
            <AiJobStatus key={job.id} jobId={job.id} labels={labels}
              errorText={job.stage === 'analysis' ? L('angles.err.analysis') : L('angles.err.angles')}
              onRetry={() => void run(job.stage === 'analysis' ? { retryAnalysis: true } : { force: true })}
              onDone={() => void run()}>
              {() => <p role="status">{L('job.done')}</p>}
            </AiJobStatus>
          ) : <div className="job" role="status"><span className="spinner" aria-hidden="true" /><span>{L('job.queued')}</span></div>}
          {job?.stage === 'analysis' ? (
            <button type="button" className="btn small ghost mt" onClick={() => void run({ skipAnalysis: true })} disabled={starting}>{L('angles.skipAnalysis')}</button>
          ) : null}
        </section>
      ) : null}

      {data.suggestedOrder && !job ? (
        <div className="callout info">
          <p>{L('angles.suggestedOrder', { order: data.suggestedOrder.names.map((n, i) => `${i + 1}. ${n}`).join(' · ') })}</p>
          <button type="button" className="btn small" onClick={() => void applyOrder()}>{L('angles.useOrder')}</button>
        </div>
      ) : null}

      {angles.length ? (
        <fieldset className="angles" aria-describedby={noPick ? 'pick-err' : undefined}>
          <legend className="sr-only">{L('angles.h1')}</legend>
          {angles.map((a) => {
            const better = a.betterId ? byId.get(a.betterId) : undefined;
            return (
              <div key={a.id} className={`card angle${a.weak ? ' weak' : ''}${pick === a.id ? ' on' : ''}`}>
                <label className="angle-main">
                  <input type="radio" name="angle" value={a.id} checked={pick === a.id} disabled={a.weak}
                    onChange={() => { setPick(a.id); setNoPick(false); }} />
                  <span>
                    <span className="row wrap gap-s">
                      <strong>{a.name}</strong>
                      <span className="tag">{approachLabel(L, a.approach)}</span>
                      <span className="tag">{objectiveLabel(L, a.objective)}</span>
                      {a.weak ? <span className="tag warn">{L('angles.challenged')}</span> : null}
                    </span>
                    <span className="angle-line">{a.line}</span>
                    <span className="muted small">{a.why}</span>
                    {a.repeat ? <span className="small warn-text">{a.repeat}</span> : null}
                  </span>
                </label>
                {a.weak && (a.better || better) ? (
                  <p className="small">
                    <strong>{L('angles.stronger')}</strong> {a.better}{' '}
                    {better ? <button type="button" className="btn small" onClick={() => { setPick(better.id); setNoPick(false); }}>{L('angles.useInstead')}</button> : null}
                  </p>
                ) : null}
                {a.weak && !better ? <Link className="btn small ghost" href={`/studio/${post.id}/story`}>{L('angles.addDetail')}</Link> : null}
              </div>
            );
          })}
        </fieldset>
      ) : null}

      {angles.length ? (
        <section className="mt">
          <div className="field">
            <label htmlFor="look">{L('angles.look')}</label>
            {data.looks.length ? (
              <select id="look" value={lookId} onChange={(e) => setLookId(e.currentTarget.value)}>
                {data.looks.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            ) : <p className="muted small">{L('angles.noLookText')} <Link href="/looks/starters">{L('angles.createOne')}</Link></p>}
          </div>
          {noPick ? <p id="pick-err" className="field-error" role="alert">{L('angles.pickFirst')}</p> : null}
        </section>
      ) : null}

      <div className="row between gap form-actions">
        <Link className="btn ghost" href={`/studio/${post.id}/story`}>{L('angles.backStory')}</Link>
        <button type="button" className="btn primary" onClick={() => void generate()} disabled={busy || !angles.length || !!job} aria-busy={busy || undefined}>{L('angles.generate')}</button>
      </div>
      {toast}
    </div>
  );
}
