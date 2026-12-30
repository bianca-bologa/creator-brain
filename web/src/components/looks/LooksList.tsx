'use client';
/* /looks (prototype Views.brand): your looks as cards with live previews, the default badge, duplicate, make default
   and delete (with a confirmation), then the first starter looks. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createLookAction, deleteLookAction, duplicateLookAction, setDefaultLookAction } from '@/app/actions/looks';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { STARTERS, categoryLabel, fontsLabel, swatchColors, type LookData } from '@/lib/looks';
import { useToast } from '../useToast';
import { LookCanvas } from './LookCanvas';
import { Starters, lookErrorText } from './Starters';
import { Swatches } from './Swatches';

export function LooksList({ locale, projectId, looks, defaultLookId, usage }: {
  locale: Locale; projectId: string; looks: LookData[]; defaultLookId: string | null; usage: Record<string, number>;
}) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<{ ok: true } | { ok: false; error: Parameters<typeof lookErrorText>[1] }>, done?: string) => {
    setBusy(key);
    const r = await fn().catch(() => null);
    setBusy(null);
    if (r?.ok) { if (done) show(done); router.refresh(); } else show(lookErrorText(L, r ? r.error : 'generic'), true);
  };
  const build = async () => {
    setBusy('new');
    const r = await createLookAction(projectId, null).catch(() => null);
    if (r?.ok) { router.push(`/looks/${r.id}`); return; }
    setBusy(null);
    show(lookErrorText(L, r ? r.error : 'generic'), true);
  };
  const remove = (d: LookData) => {
    const used = usage[d.id] ?? 0;
    if (!window.confirm(L('look.delConfirm', { name: d.name }) + (used ? ' ' + L('look.delUsed', { n: used }) : ''))) return;
    void run(`del:${d.id}`, () => deleteLookAction(projectId, d.id), L('look.deleted'));
  };

  return (
    <div className="page">
      <header className="page-head">
        <div><p className="eyebrow">{L('nav.brand')}</p><h1>{L('look.plural')}</h1><p className="muted">{L('look.lede')}</p></div>
        <button type="button" className="btn primary" onClick={() => void build()} disabled={busy !== null} aria-busy={busy === 'new' || undefined}>{busy === 'new' ? L('look.creating') : L('look.build')}</button>
      </header>
      <section aria-labelledby="yourH">
        <h2 id="yourH" className="h3">{L('look.yours')}</h2>
        {looks.length ? (
          <>
            {defaultLookId ? <p className="muted small">{L('look.defaultHint')}</p> : null}
            <ul className="ds-grid" role="list">
              {looks.map((d) => {
                const isDefault = d.id === defaultLookId;
                return (
                  <li key={d.id} className="card ds-card">
                    <Link className="ds-previews" href={`/looks/${d.id}`} aria-label={L('look.editNamed', { name: d.name })}>
                      <LookCanvas style={d.style} scene="pool" heading={L('sample.head')} body={L('sample.body')} />
                      <LookCanvas style={d.style} scene="sunrise" heading={L('sample.claps')} />
                    </Link>
                    <div className="row between gap"><h3 className="h3">{d.name}</h3>{isDefault ? <span className="tag">{L('look.default')}</span> : null}</div>
                    <p className="muted small">{L('look.cardMeta', { category: categoryLabel(L, d.category), fonts: fontsLabel(d.style) })}</p>
                    <Swatches colors={swatchColors(d.style)} />
                    <div className="row gap wrap">
                      <Link className="btn small primary" href={`/looks/${d.id}`}>{L('common.edit')}</Link>
                      <button type="button" className="btn small ghost" disabled={busy !== null} onClick={() => void run(`dup:${d.id}`, () => duplicateLookAction(projectId, d.id), L('look.duplicated'))}>{busy === `dup:${d.id}` ? L('look.working') : L('look.duplicate')}</button>
                      {!isDefault ? <button type="button" className="btn small ghost" disabled={busy !== null} onClick={() => void run(`def:${d.id}`, () => setDefaultLookAction(projectId, d.id), L('look.defaultSet', { name: d.name }))}>{busy === `def:${d.id}` ? L('look.working') : L('look.makeDefault')}</button> : null}
                      <button type="button" className="btn small ghost danger" disabled={busy !== null} onClick={() => remove(d)}>{busy === `del:${d.id}` ? L('look.working') : L('common.delete')}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <div className="empty">
            <div className="empty-art" aria-hidden="true" />
            <h3 className="h3">{L('look.emptyTitle')}</h3>
            <p className="muted">{L('look.emptyText')}</p>
            <button type="button" className="btn primary" onClick={() => void build()} disabled={busy !== null}>{L('look.build')}</button>
          </div>
        )}
      </section>
      <section aria-labelledby="startH" className="mt-l" id="starters">
        <div className="row between gap wrap"><h2 id="startH" className="h3">{L('look.starters')}</h2><Link href="/looks/starters" className="small">{L('look.seeAll', { n: STARTERS.length })}</Link></div>
        <p className="muted small">{L('look.startersHint')}</p>
        <Starters locale={locale} projectId={projectId} list={STARTERS.slice(0, 5)} onError={(m) => show(m, true)} />
      </section>
      {toast}
    </div>
  );
}

export function StartersPage({ locale, projectId }: { locale: Locale; projectId: string }) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const [busy, setBusy] = useState(false);
  const build = async () => {
    setBusy(true);
    const r = await createLookAction(projectId, null).catch(() => null);
    if (r?.ok) { router.push(`/looks/${r.id}`); return; }
    setBusy(false);
    show(lookErrorText(L, r ? r.error : 'generic'), true);
  };
  return (
    <div className="page">
      <header className="page-head">
        <div><Link href="/looks" className="back">← {L('look.plural')}</Link><h1>{L('look.starters')}</h1><p className="muted">{L('look.startersLede')}</p></div>
        <button type="button" className="btn" onClick={() => void build()} disabled={busy} aria-busy={busy || undefined}>{busy ? L('look.creating') : L('look.scratch')}</button>
      </header>
      <Starters locale={locale} projectId={projectId} list={STARTERS} onError={(m) => show(m, true)} />
      {toast}
    </div>
  );
}
