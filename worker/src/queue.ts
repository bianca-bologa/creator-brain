/* The worker's only connection: outbound HTTPS to Supabase with the worker-only secret key. It calls the four worker
   functions (claim, complete, fail, heartbeat) and downloads photos from the private "media" bucket. */
import { createClient } from '@supabase/supabase-js';
import type { ClaimedJob, Queue } from './process.ts';

export type WorkerQueue = Queue & {
  claim: (staleAfterSeconds: number) => Promise<ClaimedJob | null>;
  heartbeat: (version: string) => Promise<void>;
  download: (path: string) => Promise<Uint8Array | null>;
};

export function supabaseQueue(url: string, secretKey: string, workerId: string): WorkerQueue {
  const db = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${fn} failed: ${error.code ?? 'unknown'}`); // codes only: messages may quote data
    return data as T;
  };
  return {
    claim: async (stale) => ((await rpc<ClaimedJob[] | null>('claim_ai_job', { p_worker: workerId, p_stale_after_seconds: stale })) ?? [])[0] ?? null,
    complete: async (id, result) => (await rpc<boolean>('complete_ai_job', { p_id: id, p_worker: workerId, p_result: result })) === true,
    fail: async (id, code, retry) => (await rpc<string | null>('fail_ai_job', { p_id: id, p_worker: workerId, p_error: code, p_retry_after_seconds: retry })) ?? null,
    heartbeat: async (version) => { await rpc('worker_heartbeat', { p_worker: workerId, p_version: version }); },
    download: async (path) => {
      const { data, error } = await db.storage.from('media').download(path);
      if (error || !data) return null;
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}
