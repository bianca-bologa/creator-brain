'use client';
/* The Creator Strategy Document (prototype Views.strategy): generating state, the sectioned draft with "You said"
   facts and "AI hypothesis" kept apart, editing one section at a time, regenerate (with confirm), approve, and the
   version history. mode "onboarding" is step 6 inside the onboarding frame with its sticky action bar; mode "page"
   is /strategy inside the app shell. Render it with key={job id} so a new server state resets the job display. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { approveStrategyAction, generateStrategyAction, saveSectionAction } from '@/app/actions/strategy';
import { formatDate, translator, type MessageKey, type Translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { jobLabels } from '@/lib/jobLabels';
import { rich } from '@/lib/rich';
import { SECTION_KEYS, type HistoryEntry, type SectionKey, type StrategyDoc } from '@/lib/strategy';
import { AiJobStatus } from './AiJobStatus';
import { Md } from './Md';

type Version = { id: string; version: number; doc: StrategyDoc; source: 'ai' | 'mock' | 'edited'; updatedAt: string; approvedAt: string | null };

export type StrategyViewProps = {
  locale: Locale;
  mode: 'onboarding' | 'page';
  projectId: string;
  projectName: string;
  draft: Version | null;
  approved: Version | null;
  history: HistoryEntry[];
  job: { id: string; status: 'queued' | 'running' | 'done' | 'error' } | null;
  justApproved: boolean;
  savedProfile: boolean;
  /** The project has at least one saved look (the approved callout then opens the looks instead). */
  hasLooks: boolean;
};

const secTitle = (L: Translator, k: SectionKey) => L(`strategy.sec.${k}` as MessageKey);

export function StrategyView(p: StrategyViewProps) {
  const L = translator(p.locale);
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(p.job?.id ?? null);
  const [jobFailed, setJobFailed] = useState(p.job?.status === 'error');
  const [editing, setEditing] = useState<SectionKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'generate' | 'save' | null>(null);
  /* Auto-generate at most once, and never when the server already reported a job for this page. */
  const started = useRef(!!p.job);
  const shown = p.draft ?? p.approved;
  const first = !p.approved;

  const generate = useCallback(async () => {
    setError(null); setBusy('generate');
    const r = await generateStrategyAction(p.projectId).catch(() => null);
    setBusy(null);
    if (r?.ok) { setJobFailed(false); setJobId(r.jobId); } else setError(L('strategy.err.generic'));
  }, [p.projectId, L]);

  /* Like the prototype: entering step 6 with nothing yet starts the first draft. */
  useEffect(() => {
    if (started.current || shown || jobId) return;
    started.current = true;
    void generate();
  }, [shown, jobId, generate]);

  /* The finished job is applied on the server; re-render with the new draft and stop showing the job. */
  const onDone = useCallback(() => { started.current = true; setJobId(null); router.refresh(); }, [router]);
  const labels = jobLabels(L);

  const approve = async () => {
    if (!p.draft) return;
    setError(null); setBusy('approve');
    const r = await approveStrategyAction(p.projectId, p.draft.id, p.draft.updatedAt).catch(() => null);
    if (r?.ok) { router.push('/strategy?approved=1'); router.refresh(); return; }
    setBusy(null);
    setError(L(r?.error === 'stale' ? 'strategy.err.stale' : 'strategy.err.generic'));
    if (r?.error === 'stale') router.refresh();
  };
  const regenerate = () => { if (window.confirm(L('strategy.regenConfirm'))) void generate(); };

  const bar = (primary: React.ReactNode) => (
    <div className="ob-bar" role="group" aria-label={L('ob.actions')}>
      <Link className="btn ghost ob-back" href={`/onboarding/${p.projectId}/5`}>{L('common.back')}</Link>
      <span className="muted small saved-note" aria-live="polite">{L('common.savedAuto')}</span>
      <Link className="btn ghost ob-exit" href="/">{L('ob.saveExit')}</Link>
      {primary}
    </div>
  );
  const wrap = (inner: React.ReactNode, primary: React.ReactNode) => (p.mode === 'onboarding' ? <>{inner}{bar(primary)}</> : inner);
  const eyebrow = p.mode === 'onboarding' ? <p className="eyebrow">{L('ob.stepOf', { step: 6, total: 6 })}</p> : null;

  /* ---------- nothing written yet: generating, failed, or starting ---------- */
  if (!shown) {
    const failed = jobFailed || (!jobId && !!error);
    const inner = (
      <div className="page narrow">
        {eyebrow}
        <h1>{failed ? L('strategy.h1') : L('strategy.creating')}</h1>
        {jobId ? <AiJobStatus key={jobId} jobId={jobId} labels={{ ...labels, queued: L('strategy.loading') }} onDone={onDone} onRetry={() => void generate()} />
          : error ? <div className="callout error" role="alert">{error}</div>
          : <div className="job" role="status"><span className="spinner" aria-hidden="true" /><span>{L('strategy.starting')}</span></div>}
        {failed ? <p className="muted">{L('strategy.answersSaved')}</p> : <div className="skeleton-doc" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div className="sk" key={i} />)}</div>}
      </div>
    );
    const primary = failed
      ? <button type="button" className="btn primary ob-primary" onClick={() => void generate()} disabled={busy === 'generate'}>{L('common.retry')}</button>
      : <button type="button" className="btn primary ob-primary" disabled aria-busy="true">{L('strategy.creatingShort')}</button>;
    return wrap(inner, primary);
  }

  /* ---------- the document ---------- */
  const status = p.draft
    ? (p.approved ? <span className="badge warn">{L('strategy.unapproved', { v: p.approved.version })}</span> : <span className="badge warn">{L('strategy.draft')}</span>)
    : <span className="badge ok">{L('strategy.approvedBadge', { v: shown.version, date: formatDate(p.locale, shown.approvedAt ?? shown.updatedAt) })}</span>;
  const regenerating = !!jobId && !jobFailed;

  const jump = (k: SectionKey) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const t = document.getElementById(`sec-${k}`);
    if (!t) return;
    t.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    t.setAttribute('tabindex', '-1');
    t.focus({ preventScroll: true });
  };

  const inner = (
    <div className="page doc">
      {eyebrow}
      <header className="page-head">
        <div>
          <h1>{L('strategy.h1')}</h1>
          <p className="muted">{p.projectName} · {status}{shown.source === 'mock' ? <> <span className="tag ai">{L('job.mock')}</span></> : null}</p>
        </div>
        <div className="row gap wrap">
          <button type="button" className="btn ghost" onClick={regenerate} disabled={regenerating || busy !== null}>{L('common.regenerate')}</button>
          {p.mode === 'page' ? <Link className="btn ghost" href={`/onboarding/${p.projectId}/2`}>{L('strategy.editProfile')}</Link> : null}
          {p.draft && p.mode === 'page' ? <button type="button" className="btn primary" onClick={() => void approve()} disabled={busy !== null || regenerating} aria-busy={busy === 'approve' || undefined}>{busy === 'approve' ? L('strategy.approving') : L('strategy.approve')}</button> : null}
        </div>
      </header>
      {p.justApproved && !p.draft ? (
        <div className="callout ok" role="status"><strong>{L('strategy.approvedTitle')}</strong> {L('strategy.approvedText')}
          <div className="row gap mt">{p.hasLooks ? <Link className="btn primary small" href="/looks">{L('strategy.toLooks')}</Link> : <Link className="btn primary small" href="/looks/starters">{L('strategy.firstLook')}</Link>}<Link className="btn ghost small" href="/">{L('strategy.toDashboard')}</Link></div>
        </div>
      ) : null}
      {p.savedProfile ? <div className="callout" role="status">{L('ob.savedToast')}</div> : null}
      {p.draft && first ? (
        <div className="callout">{rich(L('strategy.reviewHint'), { said: <span className="tag fact-tag">{L('strategy.youSaid')}</span>, hyp: <span className="tag ai">{L('strategy.aiHyp')}</span> })}</div>
      ) : null}
      {error ? <div className="callout error" role="alert">{error}</div> : null}
      {jobId ? (
        <div className="mb">
          {regenerating ? <p className="muted small">{L('strategy.regenerating')}</p> : null}
          <AiJobStatus key={jobId} jobId={jobId} labels={labels} onDone={onDone} onRetry={() => void generate()} />
        </div>
      ) : null}
      <div className="doc-layout">
        <nav className="toc" aria-label={L('strategy.sections')}>
          {SECTION_KEYS.map((k, i) => <a key={k} href={`#sec-${k}`} onClick={jump(k)}>{i + 1}. {secTitle(L, k)}</a>)}
        </nav>
        <div>
          {SECTION_KEYS.map((k, i) => (
            <Section key={k} k={k} n={i + 1} L={L} doc={shown.doc} editing={editing === k} disabled={busy !== null && busy !== 'save'}
              onEdit={() => { setError(null); setEditing(k); }} onCancel={() => setEditing(null)}
              onSave={async (edit) => {
                setBusy('save');
                const r = await saveSectionAction(p.projectId, { section: k, ...edit }).catch(() => null);
                setBusy(null);
                if (r?.ok) { setEditing(null); router.refresh(); return true; }
                setError(L('strategy.err.save'));
                return false;
              }} />
          ))}
          <details className="history">
            <summary>{L('strategy.history', { n: p.history.length })}</summary>
            {p.history.length ? (
              <ol className="versions">
                {p.history.map((v) => (
                  <li key={v.id}>
                    <strong>v{v.version}</strong> · {formatDate(p.locale, v.approvedAt ?? '', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    {v.status === 'approved' ? <> <span className="badge ok">{L('strategy.current')}</span></> : null}
                    <br /><span className="muted small">{L('strategy.changed', { x: v.changes === 'first' ? L('strategy.firstVersion') : v.changes.map((c) => secTitle(L, c)).join(', ') })}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="muted">{L('strategy.noVersions')}</p>}
          </details>
        </div>
      </div>
    </div>
  );
  const primary = p.draft
    ? <button type="button" className="btn primary ob-primary" onClick={() => void approve()} disabled={busy !== null || regenerating} aria-busy={busy === 'approve' || undefined}>{busy === 'approve' ? L('strategy.approving') : L('strategy.approveContinue')}</button>
    : <Link className="btn primary ob-primary" href="/strategy">{L('common.continue')}</Link>;
  return wrap(inner, primary);
}

function Section({ k, n, L, doc, editing, disabled, onEdit, onCancel, onSave }: {
  k: SectionKey; n: number; L: Translator; doc: StrategyDoc; editing: boolean; disabled: boolean;
  onEdit: () => void; onCancel: () => void; onSave: (e: { body: string; said?: string; hypothesis?: string }) => Promise<boolean>;
}) {
  const s = doc[k];
  const title = secTitle(L, k);
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const editBtn = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) bodyRef.current?.focus();
    else if (wasEditing.current) editBtn.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const showSaid = s.said !== '' || k === 'audience';
  const showHyp = s.hypothesis !== '';
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    await onSave({
      body: String(fd.get('body') ?? ''),
      ...(showSaid ? { said: String(fd.get('said') ?? '') } : {}),
      ...(showHyp ? { hypothesis: String(fd.get('hypothesis') ?? '') } : {}),
    });
    setSaving(false);
  };
  return (
    <section className="doc-section" id={`sec-${k}`} aria-labelledby={`h-${k}`}>
      <div className="row between">
        <h2 id={`h-${k}`} className="h3"><span className="num" aria-hidden="true">{n}</span>{title}</h2>
        {editing ? null : <button ref={editBtn} type="button" className="btn small ghost" onClick={onEdit} disabled={disabled} aria-label={L('strategy.editSection', { title })}>{L('common.edit')}</button>}
      </div>
      {editing ? (
        <form className="edit-sec" onSubmit={submit}>
          {showSaid ? <><label htmlFor={`es_said_${k}`}>{L('strategy.youSaid')} <span className="opt">{L('strategy.youSaidHint')}</span></label>
            <textarea id={`es_said_${k}`} name="said" rows={4} maxLength={2000} defaultValue={s.said} /></> : null}
          <label htmlFor={`es_body_${k}`}>{L('strategy.text')}</label>
          <textarea ref={bodyRef} id={`es_body_${k}`} name="body" rows={6} maxLength={4000} defaultValue={s.body} />
          {showHyp ? <><label htmlFor={`es_hyp_${k}`}>{L('strategy.aiHyp')}</label>
            <textarea id={`es_hyp_${k}`} name="hypothesis" rows={3} maxLength={2000} defaultValue={s.hypothesis} /></> : null}
          <div className="row gap mt">
            <button className="btn primary small" type="submit" disabled={saving} aria-busy={saving || undefined}>{saving ? L('common.saving') : L('strategy.saveSection')}</button>
            <button className="btn ghost small" type="button" onClick={onCancel} disabled={saving}>{L('common.cancel')}</button>
          </div>
        </form>
      ) : (
        <>
          {s.said ? <div className="fact"><span className="tag fact-tag">{L('strategy.youSaid')}</span><Md text={s.said} /></div> : null}
          {s.body ? <div className="prose"><Md text={s.body} /></div> : null}
          {s.hypothesis ? <div className="hypo"><span className="tag ai">{L('strategy.aiHyp')}</span><Md text={s.hypothesis} /></div> : null}
        </>
      )}
    </section>
  );
}
