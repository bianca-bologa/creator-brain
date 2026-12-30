/* Pure polling logic for AI jobs, kept apart from React so it can be unit-tested. */
export type PolledJob = { status: 'queued' | 'running' | 'done' | 'error'; createdAt: string };
export type JobPhase = 'queued' | 'queuedOffline' | 'running' | 'done' | 'error';

/** Poll fast while running, slower while queued, back off further on network errors; stop when finished. */
export function nextPollDelay(status: PolledJob['status'] | null, failures: number): number | null {
  if (status === 'done' || status === 'error') return null;
  const base = status === 'running' ? 1500 : 3000;
  return Math.min(base * 2 ** Math.min(failures, 4), 30_000);
}

export function jobPhase(job: PolledJob, workerOnline: boolean | null): JobPhase {
  if (job.status === 'queued' && workerOnline === false) return 'queuedOffline';
  return job.status;
}
