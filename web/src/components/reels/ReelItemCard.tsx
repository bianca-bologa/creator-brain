'use client';
/* One hook or description: editable inline (auto-growing fields, autosaved by the parent), copy in one tap, save
   (star), and regenerate just this item. While its regeneration runs, the fields are read-only and the card shows the
   job; when it is done the parent reloads and the card starts fresh with the new text (its key includes the job). */
import { useEffect, useRef, useState } from 'react';
import type { Translator } from '@/i18n';
import { jobPhase } from '@/lib/aiJobPolling';
import { REEL_LIMITS, copyTextOf, type ReelItemView } from '@/lib/reels';
import { Icon } from '../Icon';
import { AutoGrow } from '../studio/AutoGrow';
import { hookTypeLabel } from '../studio/labels';
import { useAiJob } from '../useAiJob';

export type ItemFields = Pick<ReelItemView, 'text' | 'spoken' | 'cta' | 'hashtags'>;

export function ReelItemCard({ L, item, name, saved, job, onEdit, onToggleSave, onRegenerate, onJobDone, onMessage }: {
  L: Translator;
  item: ReelItemView;
  /** "Hook 2", "Description 1": for labels. */
  name: string;
  saved: boolean;
  job: { id: string; failed: boolean } | null;
  onEdit: (fields: ItemFields) => void;
  onToggleSave: () => void;
  onRegenerate: () => void;
  onJobDone: (jobId: string) => void;
  onMessage: (text: string, error?: boolean) => void;
}) {
  const [f, setF] = useState<ItemFields>({ text: item.text, spoken: item.spoken, cta: item.cta, hashtags: item.hashtags });
  const [edited, setEdited] = useState(item.source === 'edited');
  const main = useRef<HTMLDivElement>(null);
  const { job: polled, workerOnline } = useAiJob(job?.id ?? null);
  const phase = polled ? jobPhase(polled, workerOnline) : job ? (job.failed ? 'error' : 'queued') : null;
  const busy = phase === 'queued' || phase === 'queuedOffline' || phase === 'running';
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (phase === 'done' && polled && fired.current !== polled.id) { fired.current = polled.id; onJobDone(polled.id); }
  }, [phase, polled, onJobDone]);

  const change = (patch: Partial<ItemFields>) => {
    const next = { ...f, ...patch };
    setF(next);
    setEdited(true);
    if (next.text.trim()) onEdit(next);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(copyTextOf({ kind: item.kind, ...f })); onMessage(L('reels.copied')); } catch {
      const ta = main.current?.querySelector('textarea');
      ta?.focus(); ta?.select();
      onMessage(L('ex.copyFallback'));
    }
  };
  const hook = item.kind === 'hook';

  return (
    <li className={`card reel-item${saved ? ' saved' : ''}${busy ? ' busy' : ''}`} aria-busy={busy || undefined}>
      <div className="reel-item-head">
        <span className="small"><strong>{name}</strong>{hook && item.type ? <> <span className="tag">{hookTypeLabel(L, item.type)}</span></> : null}{edited ? <span className="muted"> · {L('reels.edited')}</span> : null}</span>
      </div>
      <div ref={main} className="reel-item-fields">
        {hook ? (
          <>
            <label className="small muted" htmlFor={`t-${item.id}`}>{L('reels.f.onScreen')}</label>
            <AutoGrow id={`t-${item.id}`} oneLine value={f.text} maxLength={REEL_LIMITS.hook} readOnly={busy} onValue={(v) => change({ text: v })} />
            <label className="small muted" htmlFor={`s-${item.id}`}>{L('reels.f.spoken')}</label>
            <AutoGrow id={`s-${item.id}`} oneLine value={f.spoken} maxLength={REEL_LIMITS.spoken} readOnly={busy} placeholder={L('reels.ph.spoken')} onValue={(v) => change({ spoken: v })} />
          </>
        ) : (
          <>
            <label className="small muted" htmlFor={`t-${item.id}`}>{L('reels.f.caption')}</label>
            <AutoGrow id={`t-${item.id}`} value={f.text} maxLength={REEL_LIMITS.description} readOnly={busy} onValue={(v) => change({ text: v })} />
            <label className="small muted" htmlFor={`c-${item.id}`}>{L('reels.f.cta')}</label>
            <AutoGrow id={`c-${item.id}`} oneLine value={f.cta} maxLength={REEL_LIMITS.cta} readOnly={busy} onValue={(v) => change({ cta: v })} />
            <label className="small muted" htmlFor={`h-${item.id}`}>{L('reels.f.hashtags')}</label>
            <input id={`h-${item.id}`} value={f.hashtags} maxLength={REEL_LIMITS.hashtags} readOnly={busy} autoCapitalize="none" spellCheck={false} onChange={(e) => change({ hashtags: e.currentTarget.value })} />
          </>
        )}
      </div>
      {phase && phase !== 'done' ? (
        phase === 'error' ? (
          <div className="job error" role="alert"><span>{L('reels.err.job')}</span> <button type="button" className="btn small" onClick={onRegenerate}>{L('common.retry')}</button></div>
        ) : (
          <div className={`job${phase === 'queuedOffline' ? ' offline' : ''}`} role="status">
            {phase !== 'queuedOffline' ? <span className="spinner" aria-hidden="true" /> : null}
            <span>{phase === 'queuedOffline' ? L('job.queuedOffline') : L('reels.regenerating')}</span>
          </div>
        )
      ) : null}
      <div className="row gap wrap reel-item-actions">
        <button type="button" className="btn small" onClick={() => void copy()} aria-label={L('reels.copyNamed', { name })}><Icon name="copy" />{L('reels.copy')}</button>
        <button type="button" className={`btn small star-btn${saved ? ' on' : ''}`} aria-pressed={saved} onClick={onToggleSave} aria-label={L('reels.saveNamed', { name })}>
          <Icon name="star" />{saved ? L('reels.savedOn') : L('reels.save')}
        </button>
        <button type="button" className="btn small ghost" onClick={onRegenerate} disabled={busy} aria-label={L('reels.regenNamed', { name })}><Icon name="refresh" />{L('common.regenerate')}</button>
      </div>
    </li>
  );
}
