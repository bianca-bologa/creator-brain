'use client';
/* Step 5: the AI's follow-up questions (prototype ob.fu.*). The questions come from a `followups` job; its state is
   shown with AiJobStatus (waiting, AI computer off, running, error with retry). When it finishes the page re-renders
   and the server stores the questions once. Answers autosave; a question can be skipped. */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { requestFollowupsAction, saveFollowupAnswersAction } from '@/app/actions/onboarding';
import { AiJobStatus } from '@/components/AiJobStatus';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { jobLabels } from '@/lib/jobLabels';
import type { Followup } from '@/lib/onboarding';

export type FollowupsHandle = { flush: () => Promise<void> };

export function Followups({ ref, locale, projectId, items, jobId: initialJob, jobFailed, beforeRequest }: {
  ref?: Ref<FollowupsHandle>; locale: Locale; projectId: string | null; items: Followup[]; jobId: string | null; jobFailed: boolean;
  beforeRequest: () => Promise<unknown>;
}) {
  const L = translator(locale);
  const router = useRouter();
  const [list, setList] = useState(items);
  const [jobId, setJobId] = useState<string | null>(initialJob);
  const [failed, setFailed] = useState(jobFailed);
  const [requestError, setRequestError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pending = useRef<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asked = useRef(false);

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const answers = pending.current;
    if (!projectId || !Object.keys(answers).length) return;
    pending.current = {};
    const r = await saveFollowupAnswersAction(projectId, { answers }).catch(() => ({ ok: false as const }));
    if (!r.ok) { pending.current = { ...answers, ...pending.current }; setSaveError(true); } else setSaveError(false);
  }, [projectId]);
  useImperativeHandle(ref, () => ({ flush }), [flush]);

  const request = useCallback(async () => {
    if (!projectId) return;
    setRequestError(false);
    await beforeRequest();
    const r = await requestFollowupsAction(projectId).catch(() => null);
    if (r?.ok) { setFailed(false); setJobId(r.jobId); } else setRequestError(true);
  }, [projectId, beforeRequest]);

  /* Like the prototype: ask once automatically when there are no questions yet. */
  useEffect(() => {
    if (asked.current || list.length || jobId || !projectId) return;
    asked.current = true;
    void request();
  }, [list.length, jobId, projectId, request]);

  const answer = (id: string, v: string) => {
    setList((l) => l.map((q) => (q.id === id ? { ...q, answer: v } : q)));
    pending.current[id] = v;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };
  const skip = async (id: string) => {
    await flush();
    setList((l) => l.map((q) => (q.id === id ? { ...q, skipped: true } : q)));
    if (projectId) {
      const r = await saveFollowupAnswersAction(projectId, { skipped: [id] }).catch(() => ({ ok: false as const }));
      setSaveError(!r.ok);
    }
  };

  const shown = list.filter((q) => !q.skipped);
  const waiting = !!jobId && !failed;
  return (
    <section className="followups" aria-labelledby="fuh" aria-busy={waiting || undefined}>
      <div className="row between">
        <h2 id="fuh" className="h3">{L('ob.fu.title')} <span className="tag ai">{L('common.ai')}</span></h2>
        <button type="button" className="btn small ghost" onClick={() => void request()} disabled={waiting}>{L('ob.fu.again')}</button>
      </div>
      <p className="muted small">{L('ob.fu.hint')}</p>
      {requestError ? <div className="callout error" role="alert">{L('ob.fu.error')}</div> : null}
      {jobId ? (
        <AiJobStatus key={jobId} jobId={jobId} labels={{ ...jobLabels(L), queued: L('ob.fu.loading') }} errorText={L('ob.fu.error')}
          onRetry={() => void request()} onDone={() => router.refresh()} />
      ) : !shown.length && !requestError ? (
        list.length ? <p className="muted">{L('ob.fu.none')}</p> : <div className="job" role="status"><span className="spinner" aria-hidden="true" /><span>{L('ob.fu.loading')}</span></div>
      ) : null}
      {!waiting ? shown.map((q) => (
        <div className="followup" key={q.id}>
          <label htmlFor={`fu_${q.id}`}>{q.question}</label>
          <textarea id={`fu_${q.id}`} rows={2} maxLength={2000} value={q.answer} onChange={(e) => answer(q.id, e.target.value)} onBlur={() => void flush()} />
          <button type="button" className="btn small ghost" onClick={() => void skip(q.id)} aria-label={`${L('common.skip')}: ${q.question}`}>{L('common.skip')}</button>
        </div>
      )) : null}
      {saveError ? <p className="field-error" role="alert">{L('common.notSaved')}</p> : null}
    </section>
  );
}
