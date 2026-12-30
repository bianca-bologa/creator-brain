'use client';
/* The Studio list (prototype Views.studio): every post of the project with its first slide as a thumbnail, its
   format, media count and status, "Continue" at the right step, and delete with a confirmation. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteContentAction } from '@/app/actions/content';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { format as formatOf, resumeHref } from '@/lib/content';
import type { StudioItem } from '@/lib/contentViews';
import { useToast } from '../useToast';
import { SlideCanvas } from './SlideCanvas';
import { agoOrDate, editedAgo, formatLabel, statusLabel, titleOf } from './labels';

export function StudioList({ locale, items }: { locale: Locale; items: StudioItem[] }) {
  const L = translator(locale);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, show] = useToast();
  const remove = async (it: StudioItem) => {
    if (!window.confirm(L('studio.delConfirm', { title: titleOf(L, it.title) }))) return;
    setBusy(it.id);
    const r = await deleteContentAction(it.id).catch(() => null);
    setBusy(null);
    if (r?.ok) { show(L('studio.deleted')); router.refresh(); } else show(L('studio.err.delete'), true);
  };
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{L('nav.studio')}</h1><p className="muted">{L('studio.lede')}</p></div>
        <Link className="btn primary large" href="/studio/new">{L('common.createContent')}</Link>
      </header>
      {items.length ? (
        <div className="content-grid">
          {items.map((it) => {
            const href = resumeHref(it);
            const f = formatOf(it.format);
            const title = titleOf(L, it.title);
            return (
              <article key={it.id} className="card content-card">
                <Link href={href} className="thumb-link" aria-label={L('studio.openNamed', { title })}>
                  {it.thumb ? (
                    <SlideCanvas src={it.thumb.url} style={it.thumb.style} heading={it.thumb.heading} body={it.thumb.body} width={216} height={Math.round(216 * f.h / f.w)}
                      placeholder={it.thumb.video ? L('new.video') : undefined} />
                  ) : <span className="thumb-empty" aria-hidden="true" />}
                </Link>
                <h2 className="h4"><Link href={href}>{title}</Link></h2>
                <p className="muted small">{formatLabel(L, it.format)} · {L('studio.media', { n: it.mediaCount })} · <span className={`badge ${it.status === 'exported' ? 'ok' : it.status === 'ready' ? 'info' : ''}`}>{statusLabel(L, it.status)}</span></p>
                <p className="muted small" suppressHydrationWarning>{editedAgo(L, locale, it.updatedAt)}{it.exportedAt ? ` · ${L('studio.exportedOn', { date: agoOrDate(locale, it.exportedAt) })}` : ''}</p>
                <div className="row gap">
                  <Link className="btn small" href={href}>{L('common.continue')}</Link>
                  <button type="button" className="btn small ghost danger" onClick={() => void remove(it)} disabled={busy === it.id} aria-label={L('studio.deleteNamed', { title })}>{L('common.delete')}</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty">
          <div className="empty-art" aria-hidden="true" />
          <h2>{L('studio.emptyTitle')}</h2>
          <p className="muted">{L('studio.emptyText')}</p>
          <Link className="btn primary" href="/studio/new">{L('common.createContent')}</Link>
        </div>
      )}
      {toast}
    </div>
  );
}
