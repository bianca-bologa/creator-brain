/* The polling loop: claims up to CONCURRENCY jobs (one by default), sends a heartbeat every 30 s, and on SIGTERM or
   SIGINT stops claiming, gives running jobs SHUTDOWN_GRACE_MS to finish, then aborts them (they are requeued). */
import type { Logger } from './log.ts';
import { processJob, type Deps } from './process.ts';
import type { WorkerQueue } from './queue.ts';

export type LoopOptions = {
  queue: WorkerQueue; deps: Omit<Deps, 'queue' | 'rows' | 'download' | 'signal'>; log: Logger;
  concurrency: number; pollMs: number; staleAfterSeconds: number; graceMs: number; version: string; once?: boolean;
};

export function startLoop(o: LoopOptions) {
  const running = new Set<Promise<unknown>>();
  const abort = new AbortController();
  let stopping = false;
  let wake: (() => void) | null = null;
  let onStop: () => void = () => {};
  const stopped = new Promise<void>((r) => { onStop = r; });
  const sleep = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); wake = () => { clearTimeout(t); r(); }; });

  const beat = () => o.queue.heartbeat(o.version).catch(() => o.log.warn('heartbeat.failed'));
  const beatTimer = setInterval(beat, 30_000);
  beatTimer.unref();

  const done = (async () => {
    await beat();
    o.log.info('worker.started', { mode: o.deps.mode, concurrency: o.concurrency });
    while (!stopping) {
      if (running.size >= o.concurrency) { await Promise.race([...running, stopped]); continue; }
      let job = null;
      try { job = await o.queue.claim(o.staleAfterSeconds); } catch { o.log.warn('claim.failed'); }
      if (job) {
        o.log.info('job.claimed', { jobId: job.id, kind: job.kind, attempt: job.attempts });
        const p: Promise<unknown> = processJob(job, { ...o.deps, queue: o.queue, rows: o.queue, download: o.queue.download, signal: abort.signal })
          .finally(() => running.delete(p));
        running.add(p);
        continue;
      }
      if (o.once && running.size === 0) break;
      await sleep(o.pollMs);
    }
    if (running.size) {
      const grace = new Promise((r) => setTimeout(r, o.graceMs).unref());
      await Promise.race([Promise.allSettled([...running]), grace]);
      if (running.size) { abort.abort(); await Promise.allSettled([...running]); }
    }
    clearInterval(beatTimer);
    o.log.info('worker.stopped');
  })();

  return {
    done,
    stop: () => { stopping = true; onStop(); wake?.(); },
  };
}
