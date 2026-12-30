'use client';
/* Loading / queued-while-offline / done / error states for one AI job. Labels come from the server (i18n). */
import { jobPhase } from '@/lib/aiJobPolling';
import { useAiJob } from './useAiJob';

export type AiJobLabels = { queued: string; queuedOffline: string; running: string; done: string; error: string; mock: string; retry: string };

export function AiJobStatus<R>({ jobId, labels, onRetry, children }: { jobId: string; labels: AiJobLabels; onRetry?: () => void; children?: (data: R) => React.ReactNode }) {
  const { job, workerOnline } = useAiJob<R>(jobId);
  if (!job) return <div className="loading" role="status"><span className="spinner" aria-hidden="true" /><strong>{labels.queued}</strong></div>;
  const phase = jobPhase(job, workerOnline);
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
        <span>{labels.error.replace('{reason}', '')}</span>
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
