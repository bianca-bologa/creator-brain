'use client';
/* Loading / queued-while-offline / done / error states for one AI job. Labels come from the caller (i18n).
   onDone runs once when the job finishes, for example to re-render the page with the applied result. */
import { useEffect, useRef } from 'react';
import { jobPhase } from '@/lib/aiJobPolling';
import { useAiJob } from './useAiJob';

export type AiJobLabels = { queued: string; queuedOffline: string; running: string; done: string; error: string; mock: string; retry: string };

export function AiJobStatus<R>({ jobId, labels, onRetry, onDone, errorText, children }: {
  jobId: string; labels: AiJobLabels; onRetry?: () => void; onDone?: (data: R) => void; errorText?: string; children?: (data: R) => React.ReactNode;
}) {
  const { job, workerOnline } = useAiJob<R>(jobId);
  const phase = job ? jobPhase(job, workerOnline) : null;
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (phase === 'done' && job?.result && onDone && fired.current !== job.id) { fired.current = job.id; onDone(job.result.data); }
  }, [phase, job, onDone]);
  if (!job) return <div className="job" role="status"><span className="spinner" aria-hidden="true" /><span>{labels.queued}</span></div>;
  if (phase === 'done' && job.result) {
    return (
      <div>
        {job.result.mode === 'mock' ? <span className="tag ai">{labels.mock}</span> : null}
        {children ? children(job.result.data) : <p role="status">{labels.done}</p>}
      </div>
    );
  }
  if (phase === 'error') {
    return (
      <div className="job error" role="alert">
        <span>{errorText ?? labels.error}</span>
        {onRetry ? <button type="button" className="btn small" onClick={onRetry}>{labels.retry}</button> : null}
      </div>
    );
  }
  return (
    <div className={`job${phase === 'queuedOffline' ? ' offline' : ''}`} role="status">
      {phase !== 'queuedOffline' ? <span className="spinner" aria-hidden="true" /> : null}
      <span>{labels[phase === 'queuedOffline' ? 'queuedOffline' : phase === 'running' ? 'running' : 'queued']}</span>
    </div>
  );
}
