'use client';
/* One reel: its hooks and descriptions. Each item is edited inline (autosaved), copied, saved (starred) or
   regenerated on its own; "Generate more" appends a new batch without repeats. Saved items come first, and the
   "Saved" filter shows only them. The brief can be changed under "Reel details" and is used for the next batch.
   While the AI writes, each section (or item) shows its job and the page reloads when it is done. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { deleteReelAction, editReelItemAction, generateReelAction, patchReelAction, regenerateReelItemAction, type ReelFail } from '@/app/actions/reels';
import { AiJobStatus } from '@/components/AiJobStatus';
import { formatDate, translator } from '@/i18n';
import { LOCALE_META, type Locale } from '@/i18n/config';
import { jobLabels } from '@/lib/jobLabels';
import { REEL_LIMITS, sortItems, type ReelFields, type ReelItemKind, type ReelItemView, type ReelView as Reel } from '@/lib/reels';
import { Icon } from '../Icon';
import { saveLabelKey, useAutosave } from '../studio/useAutosave';
import { useToast } from '../useToast';
import { ReelFieldsEditor } from './ReelFieldsEditor';
import { ReelItemCard, type ItemFields } from './ReelItemCard';

type JobRef = { id: string; failed: boolean };
export type ReelData = {
  reel: Reel;
  items: ReelItemView[];
  jobs: { hooks: JobRef | null; descriptions: JobRef | null };
  itemJobs: Record<string, JobRef>;
  applyFailed: boolean;
  strategyApproved: boolean;
  /** The reel was created but its first jobs could not be queued. */
  notQueued: boolean;
};

type Batch = 'hooks' | 'descriptions';
type Save = { kind: 'reel'; brief: ReelFields } | { kind: 'item'; id: string; patch: Partial<ItemFields> };
const KIND: Record<Batch, ReelItemKind> = { hooks: 'hook', descriptions: 'description' };

export function ReelView({ locale, data }: { locale: Locale; data: ReelData }) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const r = data.reel;
  const [brief, setBrief] = useState<ReelFields>({ topic: r.topic, videoNotes: r.videoNotes, audience: r.audience, tones: r.tones, toneNote: r.toneNote, goal: r.goal });
  const [filter, setFilter] = useState<'all' | 'saved'>('all');
  const [savedOver, setSavedOver] = useState<Record<string, boolean>>({});
  const [started, setStarted] = useState<Partial<Record<Batch, string>>>({});
  const [itemStarted, setItemStarted] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<Batch | null>(null);
  const saver = useAutosave<Save>(async (_k, v) => (v.kind === 'reel' ? await patchReelAction(r.id, v.brief) : await editReelItemAction(r.id, v.id, v.patch)).ok);

  const isSaved = useCallback((it: ReelItemView) => savedOver[it.id] ?? it.saved, [savedOver]);
  const sorted = useMemo(() => sortItems(data.items), [data.items]);
  const savedCount = data.items.filter(isSaved).length;

  const { flush } = saver;
  const reload = useCallback(async (jobId: string) => {
    await flush();
    setFinished((s) => new Set(s).add(jobId));
    router.refresh();
  }, [router, flush]);

  const failText = (e: ReelFail['error'] | undefined, fallback: 'reels.err.generate' | 'reels.err.regen') =>
    L(e === 'limit' ? 'reels.err.limit' : fallback);

  const generate = async (b: Batch) => {
    setBusy(b);
    await saver.flush();
    const res = await generateReelAction(r.id, b).catch(() => null);
    setBusy(null);
    if (!res?.ok) { show(failText(res?.error, 'reels.err.generate'), true); return; }
    setStarted((s) => ({ ...s, [b]: res.jobId }));
  };
  const regenerate = async (it: ReelItemView) => {
    await saver.flush();
    const res = await regenerateReelItemAction(r.id, it.id).catch(() => null);
    if (!res?.ok) { show(failText(res?.error, 'reels.err.regen'), true); return; }
    setItemStarted((s) => ({ ...s, [it.id]: res.jobId }));
  };
  const toggleSave = async (it: ReelItemView) => {
    const next = !isSaved(it);
    setSavedOver((s) => ({ ...s, [it.id]: next }));
    const res = await editReelItemAction(r.id, it.id, { saved: next }).catch(() => null);
    if (!res?.ok) { setSavedOver((s) => ({ ...s, [it.id]: !next })); show(L('common.notSaved'), true); return; }
    show(L(next ? 'reels.savedToast' : 'reels.unsavedToast'));
  };
  const editBrief = (v: ReelFields) => { setBrief(v); if (v.topic.trim()) saver.put('reel', { kind: 'reel', brief: v }); };
  const removeReel = async () => {
    if (!window.confirm(L('reels.delConfirm', { title: r.topic }))) return;
    const res = await deleteReelAction(r.id).catch(() => null);
    if (!res?.ok) { show(L('reels.err.delete'), true); return; }
    router.push('/reels');
  };

  const batchJob = (b: Batch): JobRef | null => {
    const id = started[b] ?? data.jobs[b]?.id ?? null;
    if (!id || finished.has(id)) return null;
    return { id, failed: !started[b] && !!data.jobs[b]?.failed };
  };
  const itemJob = (it: ReelItemView): JobRef | null => {
    const id = itemStarted[it.id] ?? data.itemJobs[it.id]?.id ?? null;
    if (!id || finished.has(id)) return null;
    return { id, failed: !itemStarted[it.id] && !!data.itemJobs[it.id]?.failed };
  };

  const section = (b: Batch) => {
    const kind = KIND[b];
    const all = sorted.filter((i) => i.kind === kind);
    const shown = filter === 'saved' ? all.filter(isSaved) : all;
    const job = batchJob(b);
    const running = !!job && !job.failed;
    const full = all.length >= REEL_LIMITS.perKind;
    const h = `${b}H`;
    return (
      <section className="reel-section" aria-labelledby={h}>
        <div className="reel-section-head">
          <div>
            <h2 id={h} className="h3">{L(b === 'hooks' ? 'reels.hooks' : 'reels.descriptions')} <span className="muted small">· {all.length}</span></h2>
            <p className="muted small">{L(b === 'hooks' ? 'reels.hooksHint' : 'reels.descriptionsHint')}</p>
          </div>
        </div>
        {job ? (
          <div className="card" aria-live="polite">
            <p className="muted">{L(b === 'hooks' ? 'reels.writingHooks' : 'reels.writingDescriptions')}</p>
            <AiJobStatus key={job.id} jobId={job.id} labels={jobLabels(L)} errorText={L('reels.err.job')}
              onRetry={() => void generate(b)} onDone={() => void reload(job.id)}>
              {() => <p role="status">{L('job.done')}</p>}
            </AiJobStatus>
          </div>
        ) : null}
        {shown.length ? (
          <ol className="reel-items">
            {shown.map((it, i) => {
              const name = L(kind === 'hook' ? 'reels.hookN' : 'reels.descriptionN', { i: all.indexOf(it) + 1 || i + 1 });
              return (
                <ReelItemCard key={`${it.id}:${it.aiJobId ?? ''}`} L={L} item={it} name={name} saved={isSaved(it)} job={itemJob(it)}
                  onEdit={(patch) => saver.put(`item:${it.id}`, { kind: 'item', id: it.id, patch: kind === 'hook' ? { text: patch.text, spoken: patch.spoken } : { text: patch.text, cta: patch.cta, hashtags: patch.hashtags } })}
                  onToggleSave={() => void toggleSave(it)} onRegenerate={() => void regenerate(it)} onJobDone={(id) => void reload(id)} onMessage={show} />
              );
            })}
          </ol>
        ) : !job ? <p className="muted small">{L(filter === 'saved' && all.length ? 'reels.noneSaved' : 'reels.noneYet')}</p> : null}
        <div className="row gap wrap reel-section-foot">
          <button type="button" className={`btn${all.length ? '' : ' primary'}`} onClick={() => void generate(b)} disabled={running || busy === b || full} aria-busy={busy === b || undefined}>
            <Icon name="plus" />{all.length ? L('reels.more') : L(b === 'hooks' ? 'reels.generateHooks' : 'reels.generateDescriptions')}
          </button>
          {full ? <span className="muted small">{L('reels.full', { n: REEL_LIMITS.perKind })}</span> : null}
        </div>
      </section>
    );
  };

  const saveKey = saveLabelKey(saver.status);

  return (
    <div className="page reel-page">
      <Link className="back" href="/reels" onClick={() => void saver.flush()}>← {L('reels.back')}</Link>
      <header className="page-head">
        <div>
          <h1>{brief.topic.trim() || r.topic}</h1>
          <p className="muted small" suppressHydrationWarning>{L('reels.created', { date: formatDate(locale, r.createdAt) })} · {LOCALE_META[r.lang].name}</p>
        </div>
        <button type="button" className="btn ghost danger small" onClick={() => void removeReel()}>{L('reels.deleteReel')}</button>
      </header>

      {data.notQueued ? <div className="callout warn" role="status">{L('reels.notQueued')}</div> : null}
      {data.applyFailed ? <div className="callout error" role="alert">{L('reels.applyFailed')}</div> : null}
      {r.lang !== locale ? <div className="callout info">{L('reels.otherLang', { lang: LOCALE_META[r.lang].name })}</div> : null}

      <details className="more card reel-details">
        <summary>{L('reels.details')}</summary>
        <p className="muted small">{L('reels.detailsHint')} {L(data.strategyApproved ? 'reels.ctxStrategy' : 'reels.ctxNoStrategy')}</p>
        <ReelFieldsEditor L={L} locale={locale} idPrefix="rd" value={brief} topicError={!brief.topic.trim()} onMessage={show} onChange={editBrief} />
      </details>

      <div className="row gap wrap reel-filter" role="group" aria-label={L('reels.filter')}>
        <button type="button" className={`tab${filter === 'all' ? ' on' : ''}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{L('common.all')}</button>
        <button type="button" className={`tab${filter === 'saved' ? ' on' : ''}`} aria-pressed={filter === 'saved'} onClick={() => setFilter('saved')}>
          <Icon name="star" />{L('reels.filter.saved', { n: savedCount })}
        </button>
      </div>

      {section('hooks')}
      {section('descriptions')}

      <p className={`muted small${saver.status === 'error' ? ' field-error' : ''}`} role="status" aria-live="polite">{saveKey ? L(saveKey) : L('common.savedAuto')}</p>
      {toast}
    </div>
  );
}
