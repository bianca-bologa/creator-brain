/* The worker's only connection: outbound HTTPS to Supabase with the worker-only secret key. It calls the four worker
   functions (claim, complete, fail, heartbeat), reads the job owner's rows that a job's input is built from
   (jobInput.ts), and downloads photos from the private "media" bucket. The secret key bypasses Row Level Security,
   so every read here filters on the job's user_id explicitly. */
import { createClient } from '@supabase/supabase-js';
import type { ContentRow, MediaRow, ProjectRow, ReelItemRow, ReelRow, Rows } from './jobInput.ts';
import type { ClaimedJob, Queue } from './process.ts';

export type WorkerQueue = Queue & Rows & {
  claim: (staleAfterSeconds: number) => Promise<ClaimedJob | null>;
  heartbeat: (version: string) => Promise<void>;
  download: (path: string) => Promise<Uint8Array | null>;
};

const PROJECT_COLUMNS = 'id, user_id, name, creator_name, platform, followers, country, primary_language, account_status, profile, audience, objectives, extra, followups, default_look_id';
const CONTENT_COLUMNS = 'id, user_id, project_id, title, format, story, chosen_angle, look_id';
const MEDIA_COLUMNS = 'id, user_id, content_project_id, kind, mime_type, storage_path, preview_path, position, analysis';
const REEL_COLUMNS = 'id, user_id, project_id, topic, video_notes, audience, tones, tone_note, goal';
const REEL_ITEM_COLUMNS = 'id, user_id, reel_id, kind, position, text, spoken, cta, saved';

export const workerClient = (url: string, secretKey: string) =>
  createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
type Db = ReturnType<typeof workerClient>;

export function supabaseQueue(url: string, secretKey: string, workerId: string): WorkerQueue {
  const db = workerClient(url, secretKey);
  return { ...supabaseRows(db), ...supabaseWorkerCalls(db, workerId) };
}
const fail = (what: string, error: { code?: string } | null): never => { throw new Error(`${what} failed: ${error?.code ?? 'unknown'}`); }; // codes only: messages may quote data

function supabaseWorkerCalls(db: Db, workerId: string): Omit<WorkerQueue, keyof Rows> {
  const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(fn, args);
    if (error) fail(fn, error);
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

/** The reads a job's input is built from. Exported for the app's integration tests, which play the worker. */
export function supabaseRows(db: Db): Rows {
  return {
    project: async (uid, pid) => {
      const { data, error } = await db.from('projects').select(PROJECT_COLUMNS).eq('user_id', uid).eq('id', pid).maybeSingle();
      if (error) fail('projects', error);
      return (data as ProjectRow | null) ?? null;
    },
    approvedStrategy: async (uid, pid) => {
      const { data, error } = await db.from('strategies').select('sections').eq('user_id', uid).eq('project_id', pid).eq('status', 'approved').limit(1);
      if (error) fail('strategies', error);
      return ((data ?? []) as { sections: unknown }[])[0] ?? null;
    },
    content: async (uid, cid) => {
      const { data, error } = await db.from('content_projects').select(CONTENT_COLUMNS).eq('user_id', uid).eq('id', cid).maybeSingle();
      if (error) fail('content_projects', error);
      return (data as ContentRow | null) ?? null;
    },
    media: async (uid, cid) => {
      const { data, error } = await db.from('media_assets').select(MEDIA_COLUMNS).eq('user_id', uid).eq('content_project_id', cid).order('position', { ascending: true }).limit(50);
      if (error) fail('media_assets', error);
      return (data ?? []) as MediaRow[];
    },
    recentContent: async (uid, pid, limit) => {
      const { data, error } = await db.from('content_projects').select('id, title, chosen_angle').eq('user_id', uid).eq('project_id', pid)
        .order('updated_at', { ascending: false }).limit(limit);
      if (error) fail('content_projects', error);
      return (data ?? []) as Pick<ContentRow, 'id' | 'title' | 'chosen_angle'>[];
    },
    looks: async (uid, pid, ids) => {
      const { data, error } = await db.from('looks').select('id, name').eq('user_id', uid).eq('project_id', pid).in('id', ids);
      if (error) fail('looks', error);
      return (data ?? []) as { id: string; name: string }[];
    },
    reel: async (uid, rid) => {
      const { data, error } = await db.from('reels').select(REEL_COLUMNS).eq('user_id', uid).eq('id', rid).maybeSingle();
      if (error) fail('reels', error);
      return (data as ReelRow | null) ?? null;
    },
    reelItems: async (uid, rid) => {
      const { data, error } = await db.from('reel_items').select(REEL_ITEM_COLUMNS).eq('user_id', uid).eq('reel_id', rid).order('position', { ascending: true }).limit(100);
      if (error) fail('reel_items', error);
      return (data ?? []) as ReelItemRow[];
    },
  };
}
