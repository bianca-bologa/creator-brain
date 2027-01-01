'use client';
/* The Reels list: the project's reels, newest first, with topic, status, item counts and date; "New reel"; delete
   with a confirmation. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteReelAction } from '@/app/actions/reels';
import { formatDate, translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { ReelListItem } from '@/lib/reels';
import { Icon } from '../Icon';
import { useToast } from '../useToast';

const BADGE: Record<ReelListItem['status'], string> = { draft: '', generating: 'info', ready: 'ok', failed: 'warn' };

export function ReelList({ locale, items }: { locale: Locale; items: ReelListItem[] }) {
  const L = translator(locale);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, show] = useToast();
  const remove = async (it: ReelListItem) => {
    if (!window.confirm(L('reels.delConfirm', { title: it.topic }))) return;
    setBusy(it.id);
    const r = await deleteReelAction(it.id).catch(() => null);
    setBusy(null);
    if (r?.ok) { show(L('reels.deleted')); router.refresh(); } else show(L('reels.err.delete'), true);
  };
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{L('nav.reels')}</h1><p className="muted">{L('reels.lede')}</p></div>
        <Link className="btn primary large" href="/reels/new"><Icon name="plus" />{L('reels.new')}</Link>
      </header>
      {items.length ? (
        <ul className="reel-list">
          {items.map((it) => (
            <li key={it.id} className="card reel-row">
              <div className="reel-row-main">
                <h2 className="h4"><Link href={`/reels/${it.id}`} aria-label={L('reels.openNamed', { title: it.topic })}>{it.topic}</Link></h2>
                <p className="muted small">
                  <span className={`badge ${BADGE[it.status]}`}>{L(`reels.status.${it.status}`)}</span>
                  {' '}{L('reels.hooksN', { n: it.hooks })} · {L('reels.descriptionsN', { n: it.descriptions })}{it.saved ? ` · ${L('reels.savedN', { n: it.saved })}` : ''}
                </p>
                <p className="muted small" suppressHydrationWarning>{L('reels.created', { date: formatDate(locale, it.createdAt) })}</p>
              </div>
              <div className="row gap">
                <Link className="btn small" href={`/reels/${it.id}`}>{L('common.open')}</Link>
                <button type="button" className="btn small ghost danger" onClick={() => void remove(it)} disabled={busy === it.id} aria-label={L('reels.deleteNamed', { title: it.topic })}>{L('common.delete')}</button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <div className="empty-art" aria-hidden="true" />
          <h2>{L('reels.emptyTitle')}</h2>
          <p className="muted">{L('reels.emptyText')}</p>
          <Link className="btn primary" href="/reels/new">{L('reels.new')}</Link>
        </div>
      )}
      {toast}
    </div>
  );
}
