'use client';
/* Polls GET /api/v1/ai-jobs/:id until the job is done or failed. Polling (not Realtime) keeps it simple and works
   the same for a future native client. */
import { useEffect, useState } from 'react';
import { nextPollDelay, type PolledJob } from '@/lib/aiJobPolling';

export type AiJobState<R> = { job: (PolledJob & { id: string; error: string | null; result: { mode: 'mock' | 'claude'; data: R } | null }) | null; workerOnline: boolean | null; networkError: boolean };

export function useAiJob<R = unknown>(jobId: string | null): AiJobState<R> {
  const [state, setState] = useState<AiJobState<R>>({ job: null, workerOnline: null, networkError: false });
  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const tick = async () => {
      let status: PolledJob['status'] | null = null;
      try {
        const res = await fetch(`/api/v1/ai-jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { job: AiJobState<R>['job']; workerOnline: boolean | null };
        failures = 0;
        status = body.job?.status ?? null;
        if (!stop) setState({ job: body.job, workerOnline: body.workerOnline, networkError: false });
      } catch {
        failures++;
        if (!stop) setState((s) => ({ ...s, networkError: true }));
      }
      const delay = nextPollDelay(status, failures);
      if (!stop && delay !== null) timer = setTimeout(tick, delay);
    };
    tick();
    return () => { stop = true; if (timer) clearTimeout(timer); };
  }, [jobId]);
  return state;
}
