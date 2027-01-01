'use client';
/* New reel: the brief, then "Create hooks and captions" creates the reel in the current project and queues its first
   hooks and descriptions. No onboarding, strategy, look or photo needed. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createReelAction } from '@/app/actions/reels';
import { translator } from '@/i18n';
import { LOCALE_META, type Locale } from '@/i18n/config';
import type { ReelFields } from '@/lib/reels';
import { useToast } from '../useToast';
import { ReelFieldsEditor } from './ReelFieldsEditor';

export function NewReel({ locale, projectId, audience, strategyApproved }: { locale: Locale; projectId: string; audience: string; strategyApproved: boolean }) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const [value, setValue] = useState<ReelFields>({ topic: '', videoNotes: '', audience, tones: [], toneNote: '', goal: 'none' });
  const [topicError, setTopicError] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.topic.trim()) { setTopicError(true); document.getElementById('nr-topic')?.focus(); return; }
    setBusy(true);
    const r = await createReelAction(projectId, value).catch(() => null);
    if (!r?.ok) {
      setBusy(false);
      show(L(r?.error === 'limit' ? 'reels.err.limit' : r?.error === 'invalid' ? 'reels.err.topic' : 'reels.err.create'), true);
      return;
    }
    router.push(`/reels/${r.id}${r.queued ? '' : '?queued=0'}`);
  };

  return (
    <div className="page narrow">
      <Link className="back" href="/reels">← {L('reels.back')}</Link>
      <header className="page-head"><div><h1>{L('reels.new.h1')}</h1><p className="muted">{L('reels.new.lede')}</p></div></header>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <ReelFieldsEditor L={L} locale={locale} idPrefix="nr" value={value} topicError={topicError} onMessage={show}
          audienceNote={audience ? L('reels.audienceFromProject') : null}
          onChange={(v) => { setValue(v); if (v.topic.trim()) setTopicError(false); }} />
        <p className="muted small">{L(strategyApproved ? 'reels.ctxStrategy' : 'reels.ctxNoStrategy')} {L('reels.langNote', { lang: LOCALE_META[locale].name })}</p>
        <div className="row between gap form-actions">
          <Link className="btn ghost" href="/reels">{L('common.cancel')}</Link>
          <button type="submit" className="btn primary" disabled={busy} aria-busy={busy || undefined}>{L('reels.create')}</button>
        </div>
      </form>
      {toast}
    </div>
  );
}
