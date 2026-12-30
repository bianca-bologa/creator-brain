/* Strategy versions. A project has at most one draft and one approved version (unique indexes); earlier approved
   versions are archived by approve_strategy(), which runs with the caller's rights so RLS applies inside it.
   Every query filters on user_id in addition to RLS, and documents are validated before they are written. */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseDoc, type StrategyDoc } from '@/lib/strategy';
import type { Database, Json, Lang, StrategyRow } from '@/types/db';
import { Uuid } from '../validation/common';
import { StrategyDocInput } from '../validation/strategy';
import { RepoError, fromPostgrest } from './errors';

type Db = SupabaseClient<Database>;

export type StrategyView = {
  id: string;
  version: number;
  status: StrategyRow['status'];
  doc: StrategyDoc;
  lang: Lang;
  source: StrategyRow['source'];
  model: string | null;
  aiJobId: string | null;
  approvedAt: string | null;
  updatedAt: string;
};

const COLUMNS = 'id, version, status, sections, lang, source, model, ai_job_id, approved_at, updated_at';
type Row = Pick<StrategyRow, 'id' | 'version' | 'status' | 'sections' | 'lang' | 'source' | 'model' | 'ai_job_id' | 'approved_at' | 'updated_at'>;

export const toStrategyView = (r: Row): StrategyView => ({
  id: r.id, version: r.version, status: r.status, doc: parseDoc(r.sections), lang: r.lang, source: r.source,
  model: r.model, aiJobId: r.ai_job_id, approvedAt: r.approved_at, updatedAt: r.updated_at,
});

/** Every version of a project's strategy, newest first. */
/**
 * A project's versions, newest first. Next.js memoizes identical GET requests within one server render, so a
 * second read after a write in the same render would return the first answer: `fresh` sends a different (equivalent)
 * query that is never served from that memo.
 */
export async function listStrategies(db: Db, userId: string, projectId: string, opts: { fresh?: boolean } = {}): Promise<StrategyView[]> {
  const pid = Uuid.safeParse(projectId);
  if (!pid.success) throw new RepoError('not_found');
  let q = db.from('strategies').select(COLUMNS).eq('user_id', Uuid.parse(userId)).eq('project_id', pid.data)
    .order('version', { ascending: false });
  if (opts.fresh) q = q.order('id', { ascending: true });
  const { data, error } = await q.limit(200);
  if (error) throw fromPostgrest(error);
  return ((data ?? []) as Row[]).map(toStrategyView);
}

export type DraftWrite = { doc: StrategyDoc; lang: Lang; source: StrategyRow['source']; model?: string | null; aiJobId?: string | null };

export async function createDraft(db: Db, userId: string, projectId: string, version: number, w: DraftWrite): Promise<StrategyView> {
  const doc = StrategyDocInput.parse(w.doc);
  const { data, error } = await db.from('strategies').insert({
    user_id: Uuid.parse(userId), project_id: Uuid.parse(projectId), version: Math.max(1, Math.trunc(version)), status: 'draft',
    sections: doc as unknown as Json, lang: w.lang, source: w.source, model: w.model ?? null, ai_job_id: w.aiJobId ? Uuid.parse(w.aiJobId) : null,
  }).select(COLUMNS).single();
  if (error) throw fromPostgrest(error);
  return toStrategyView(data as Row);
}

/** Rewrites a draft. Approved and archived versions are never changed (status filter). */
export async function updateDraft(db: Db, userId: string, strategyId: string, w: DraftWrite): Promise<StrategyView> {
  const id = Uuid.safeParse(strategyId);
  if (!id.success) throw new RepoError('not_found');
  const doc = StrategyDocInput.parse(w.doc);
  const patch: Database['public']['Tables']['strategies']['Update'] = { sections: doc as unknown as Json, lang: w.lang, source: w.source };
  if (w.model !== undefined) patch.model = w.model;
  if (w.aiJobId !== undefined) patch.ai_job_id = w.aiJobId ? Uuid.parse(w.aiJobId) : null;
  const { data, error } = await db.from('strategies').update(patch).eq('user_id', Uuid.parse(userId)).eq('id', id.data).eq('status', 'draft')
    .select(COLUMNS).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toStrategyView(data as Row);
}

/** Approves a version atomically (archives the previous approved one). */
export async function approveStrategyVersion(db: Db, userId: string, strategyId: string): Promise<StrategyView> {
  Uuid.parse(userId);
  const id = Uuid.safeParse(strategyId);
  if (!id.success) throw new RepoError('not_found');
  const { data, error } = await db.rpc('approve_strategy', { p_strategy_id: id.data });
  if (error) throw error.code === 'P0002' ? new RepoError('not_found') : fromPostgrest(error);
  if (!data) throw new RepoError('not_found');
  return toStrategyView(data as Row);
}
