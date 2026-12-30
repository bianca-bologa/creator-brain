'use client';
/* Starter looks (prd.md 4.2): a grid of previews; each opens a dialog with two more previews and what the look is
   made of. "Customise this look" creates the creator's own copy and opens it in the Look builder. */
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { createLookAction, type LookFail } from '@/app/actions/looks';
import { translator, type MessageKey, type Translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { fontsLabel, paletteName, starter, starterDesc, starterName, treatmentName, type Starter } from '@/lib/looks';
import { LookCanvas } from './LookCanvas';

export const lookErrorText = (L: Translator, e: LookFail['error']) =>
  L(e === 'limit' ? 'look.err.limit' : e === 'stale' ? 'look.err.stale' : e === 'invalid' ? 'look.err.invalid' : 'look.err.generic');

export function Starters({ locale, projectId, list, onError }: { locale: Locale; projectId: string; list: readonly Starter[]; onError: (msg: string) => void }) {
  const L = translator(locale);
  const router = useRouter();
  const dlg = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = starter(current);

  const open = (id: string) => { setCurrent(id); dlg.current?.showModal(); };
  const close = () => dlg.current?.close();
  const use = async () => {
    if (!t) return;
    setBusy(true);
    const r = await createLookAction(projectId, t.id).catch(() => null);
    if (r?.ok) { router.push(`/looks/${r.id}`); return; }
    setBusy(false);
    close();
    onError(lookErrorText(L, r ? r.error : 'generic'));
  };

  return (
    <>
      <div className="tpl-grid">
        {list.map((s) => (
          <article className="tpl" key={s.id}>
            <button type="button" className="tpl-btn" aria-haspopup="dialog" aria-label={L('look.previewNamed', { name: starterName(L, s.id) })} onClick={() => open(s.id)}>
              <LookCanvas style={s.style} scene="pool" heading={L('sample.head')} width={240} height={300} />
              <span className="tpl-name">{starterName(L, s.id)}</span>
              <span className="muted small">{starterDesc(L, s.id)}</span>
            </button>
          </article>
        ))}
      </div>
      <dialog ref={dlg} className="modal" aria-labelledby="tplTitle" onClick={(e) => { if (e.target === dlg.current && !busy) close(); }} onClose={() => setCurrent(null)}>
        {t ? (
          <div className="dlg">
            <div className="row between gap"><h2 id="tplTitle" className="h3">{starterName(L, t.id)}</h2><button type="button" className="btn ghost small" onClick={close}>{L('common.close')}</button></div>
            <p className="muted small">{starterDesc(L, t.id)}</p>
            <div className="dlg-body">
              <div className="dlg-previews">
                <LookCanvas style={t.style} scene="sunrise" heading={L('sample.claps')} body={L('sample.clapsBody')} width={324} height={405} />
                <LookCanvas style={t.style} scene="alarm" heading={L('sample.alarm')} body={L('sample.alarmBody')} width={324} height={405} />
              </div>
              <dl className="spec">
                <dt>{L('look.spec.fonts')}</dt><dd>{fontsLabel(t.style)}</dd>
                <dt>{L('look.spec.palette')}</dt><dd>{paletteName(L, t.parts.palette)}</dd>
                <dt>{L('look.spec.style')}</dt><dd>{treatmentName(L, t.parts.treatment)}</dd>
                <dt>{L('look.spec.position')}</dt><dd>{L('look.spec.positionValue', { pos: L(`posTo.${t.style.position}` as MessageKey), align: L(`align.${t.style.align}` as MessageKey).toLowerCase() })}</dd>
              </dl>
            </div>
            <div className="row gap end">
              <button type="button" className="btn ghost" onClick={close} disabled={busy}>{L('common.back')}</button>
              <button type="button" className="btn primary" onClick={() => void use()} disabled={busy} aria-busy={busy || undefined}>{busy ? L('look.creating') : L('look.customise')}</button>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
