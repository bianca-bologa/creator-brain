/* For the app's integration tests that play the worker: builds a claimed job's input exactly as the worker does,
   with the worker's own builder and database reads (worker/src/jobInput.ts, worker/src/queue.ts) against the fake
   Supabase, as the service role. The job's `input` column is never read. */
import { buildJobInput, type BuiltInput, type JobRef } from '../../../worker/src/jobInput.ts';
import { supabaseRows, workerClient } from '../../../worker/src/queue.ts';

export function workerInputs(url: string, serviceKey: string) {
  const rows = supabaseRows(workerClient(url, serviceKey));
  return (job: JobRef): Promise<BuiltInput> => buildJobInput(job, rows);
}
