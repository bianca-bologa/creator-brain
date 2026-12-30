'use client';
/* Export (prototype exportView, prd.md 6.5): PNG or JPEG (quality selectable) at the format's full resolution, drawn
   by the shared renderer from the ORIGINAL photos (fresh signed URLs, never the previews); one slide, or all of them
   as a ZIP with the caption file; copy the caption. Where the browser can share files (phones), "Share" hands the
   images to the system sheet: save to Photos or send to Instagram. The originals are never modified; the post is
   marked exported and stays editable. */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { exportSourcesAction, recordExportAction } from '@/app/actions/content';
import { formatNumber, translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { format as formatOf } from '@/lib/content';
import { effectiveStyle } from '@/lib/editor';
import { JPEG_QUALITY, captionText, exportNames, mimeOf, qualityOf, type ImageKind } from '@/lib/export/names';
import { zip } from '@/lib/export/zip';
import { ExportFailure, corsBlocked, loadImage, renderSlideBlob } from '@/lib/render';
import { useToast } from '../useToast';
import { FlowSteps } from './FlowSteps';
import { SlideCanvas } from './SlideCanvas';
import { agoOrDate, roleLabel } from './labels';
import type { SlidesData } from './slidesData';

const THUMB_W = 64;
type Problem = { code: 'photo' | 'tainted' | 'encode' | 'sources' | 'share' | 'generic'; slide?: number };
type Phase = { kind: 'idle' } | { kind: 'working'; done: number; total: number } | { kind: 'error'; problem: Problem };

class SlideProblem extends Error { constructor(public readonly problem: Problem) { super(problem.code); } }

/** Starts a download of a blob (an object URL, released a minute later). */
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ExportView({ locale, data }: { locale: Locale; data: SlidesData; start?: number }) {
  const L = useMemo(() => translator(locale), [locale]);
  const [toast, show] = useToast();
  const [kind, setKind] = useState<ImageKind>('jpeg');
  const [quality, setQuality] = useState<number>(JPEG_QUALITY.initial);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [canShare, setCanShare] = useState(false);
  /** Settings whose files are rendered and wait for one more tap on Share. */
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [exportedAt, setExportedAt] = useState(data.exportedAt);
  const cache = useRef<{ key: string; files: File[] } | null>(null);
  const capRef = useRef<HTMLTextAreaElement>(null);
  const f = formatOf(data.format);
  /* Video slides are for a later phase; everything else exports. */
  const slides = data.slides.filter((s) => !(s.mediaId && data.photos[s.mediaId]?.video));
  const names = exportNames(data.title, kind, { slide: L('ex.fileSlide'), carousel: L('ex.fileCarousel'), caption: L('ex.fileCaption') });
  const caption = captionText(data.caption, data.cta, data.hashtags);
  const busy = phase.kind === 'working';
  const settings = `${kind}:${kind === 'jpeg' ? quality : ''}`;

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const probe = new File([new Uint8Array([0])], 'probe.png', { type: 'image/png' });
        setCanShare(typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] }));
      } catch { setCanShare(false); }
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const shareReady = readyKey === settings;

  /** Renders slides (all, or one) from the original photos. Throws SlideProblem. */
  const render = async (only?: number): Promise<File[]> => {
    if (only === undefined && cache.current?.key === settings) return cache.current.files;
    const r = await exportSourcesAction(data.post.id).catch(() => null);
    if (!r?.ok) throw new SlideProblem({ code: 'sources' });
    const src = new Map(r.sources.map((x) => [x.slideId, x]));
    const pick = only === undefined ? slides.map((_, j) => j) : [only];
    const files: File[] = [];
    for (const [step, j] of pick.entries()) {
      setPhase({ kind: 'working', done: step + 1, total: pick.length });
      const s = slides[j]!;
      const url = src.get(s.id)?.url ?? null;
      let img: HTMLImageElement | null = null;
      if (url) {
        try { img = await loadImage(url); } catch {
          throw new SlideProblem({ code: (await corsBlocked(url)) ? 'tainted' : 'photo', slide: j + 1 });
        }
      }
      try {
        const blob = await renderSlideBlob(img, { heading: s.heading, body: s.body }, effectiveStyle(data.look.style, s.style), f.w, f.h, mimeOf(kind), qualityOf(quality));
        files.push(new File([blob], names.slide(j), { type: mimeOf(kind) }));
      } catch (e) {
        throw new SlideProblem(e instanceof ExportFailure ? { code: e.code, slide: j + 1 } : { code: 'generic', slide: j + 1 });
      }
    }
    if (only === undefined) cache.current = { key: settings, files };
    return files;
  };

  const done = async () => {
    const r = await recordExportAction(data.post.id).catch(() => null);
    if (r?.ok) setExportedAt(r.exportedAt);
  };
  const fail = (e: unknown) => setPhase({ kind: 'error', problem: e instanceof SlideProblem ? e.problem : { code: 'generic' } });

  const downloadAll = async () => {
    if (busy) return;
    try {
      const files = await render();
      const entries = await Promise.all(files.map(async (x) => ({ name: x.name, data: new Uint8Array(await x.arrayBuffer()) })));
      entries.push({ name: names.caption, data: new TextEncoder().encode(caption + '\n') });
      save(new Blob([zip(entries)], { type: 'application/zip' }), names.zip);
      setPhase({ kind: 'idle' });
      show(L('ex.downloaded', { n: files.length }));
      await done();
    } catch (e) { fail(e); }
  };
  const downloadOne = async (j: number) => {
    if (busy) return;
    try {
      const [file] = await render(j);
      save(file!, file!.name);
      setPhase({ kind: 'idle' });
      show(L('ex.downloaded', { n: 1 }));
      await done();
    } catch (e) { fail(e); }
  };
  const share = async () => {
    if (busy) return;
    try {
      const files = await render();
      setPhase({ kind: 'idle' });
      const payload = { files, title: data.title || undefined };
      if (!navigator.canShare?.(payload)) throw new SlideProblem({ code: 'share' });
      await navigator.share(payload);
      setReadyKey(null);
      show(L('ex.shared'));
      await done();
    } catch (e) {
      const name = e instanceof DOMException || e instanceof Error ? e.name : '';
      if (name === 'AbortError') { setPhase({ kind: 'idle' }); return; } // the person closed the share sheet
      /* Rendering took long enough that the tap no longer counts as one: the files are ready, one more tap shares. */
      if (name === 'NotAllowedError' && cache.current?.key === settings) { setPhase({ kind: 'idle' }); setReadyKey(settings); return; }
      fail(e instanceof SlideProblem ? e : new SlideProblem({ code: 'share' }));
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(caption); show(L('ex.copied')); } catch { capRef.current?.select(); show(L('ex.copyFallback')); }
  };

  const problemText = (p: Problem) => {
    switch (p.code) {
      case 'photo': return L('ex.err.photo', { i: p.slide ?? 1 });
      case 'tainted': return L('ex.err.tainted');
      case 'encode': return L('ex.err.encode');
      case 'sources': return L('ex.err.sources');
      case 'share': return L('ex.err.share');
      default: return L('common.errorTitle');
    }
  };
  const when = exportedAt ? agoOrDate(locale, exportedAt) : '';
  const ext = kind === 'png' ? 'PNG' : 'JPEG';

  return (
    <div className="page">
      <FlowSteps L={L} post={data.post} current="export" />
      <header className="page-head">
        <div><h1>{L('ex.title')}</h1><p className="muted">{L('ex.lede')}</p></div>
        <div className="row gap wrap"><Link className="btn ghost" href={`/studio/${data.post.id}/editor`}>{L('step.design')}</Link></div>
      </header>
      <div className="grid-2">
        <form className="card" noValidate onSubmit={(e) => { e.preventDefault(); void downloadAll(); }}>
          <fieldset className="seg"><legend>{L('ex.type')}</legend>
            {(['jpeg', 'png'] as const).map((k) => (
              <label key={k}><input type="radio" name="exType" value={k} checked={kind === k} onChange={() => setKind(k)} disabled={busy} /><span>{k === 'png' ? 'PNG' : 'JPEG'}</span></label>
            ))}
          </fieldset>
          {kind === 'jpeg' ? (
            <div className="field range">
              <label htmlFor="exQ">{L('ex.quality')} <output htmlFor="exQ">{quality} %</output></label>
              <input type="range" id="exQ" min={JPEG_QUALITY.min} max={JPEG_QUALITY.max} step={JPEG_QUALITY.step} value={quality} disabled={busy}
                aria-describedby="exQh" onChange={(e) => setQuality(Number(e.target.value))} />
              <p className="hint" id="exQh">{L('ex.jpeg')}</p>
            </div>
          ) : <p className="muted small">{L('ex.png')}</p>}
          <p className="small"><strong>{L('ex.size')}:</strong> {L('ex.sizeValue', { w: formatNumber(locale, f.w, { useGrouping: false }), h: formatNumber(locale, f.h, { useGrouping: false }) })} · {ext}</p>
          <div className="row gap wrap mt">
            <button type="submit" className="btn primary large" disabled={busy} aria-busy={busy || undefined}>{busy ? L('ex.exporting') : L('ex.all', { n: slides.length })}</button>
            {canShare ? (
              <button type="button" className="btn large" onClick={() => void share()} disabled={busy}>{L('ex.share', { n: slides.length })}</button>
            ) : null}
          </div>
          {canShare ? <p className="hint mt-s">{L('ex.shareHint')}</p> : null}
          <p className="small" role="status" aria-live="polite">
            {phase.kind === 'working' ? L('ex.progress', { i: phase.done, n: phase.total }) : shareReady ? L('ex.shareReady') : ''}
          </p>
          {phase.kind === 'error' ? <div className="callout error" role="alert">{problemText(phase.problem)}</div> : null}
          {exportedAt ? <div className="callout ok mt" suppressHydrationWarning><strong>{L('status.exported')}.</strong> {L('ex.lastAt', { when })}</div> : null}
        </form>
        <section className="card" aria-labelledby="indH">
          <h2 id="indH" className="h3">{L('ex.individual')}</h2>
          <ul className="ex-list">
            {slides.map((s, j) => {
              const ph = s.mediaId ? data.photos[s.mediaId] : undefined;
              return (
                <li key={s.id}>
                  <SlideCanvas src={ph?.url ?? null} style={effectiveStyle(data.look.style, s.style)} heading={s.heading} body={s.body} width={THUMB_W} height={Math.round(THUMB_W * f.h / f.w)} />
                  <span className="grow small">{L('common.slideN', { i: j + 1 })} · {roleLabel(L, s.role)}<br /><span className="muted">{names.slide(j)}{s.mediaId ? '' : ` · ${L('ex.noPhoto')}`}</span></span>
                  <button type="button" className="btn small" onClick={() => void downloadOne(j)} disabled={busy} aria-label={L('ex.downloadN', { i: j + 1 })}>{L('ex.download')}</button>
                </li>
              );
            })}
          </ul>
          <h3 className="h4 mt"><label htmlFor="capOut">{L('ex.captionTitle')}</label></h3>
          <textarea id="capOut" ref={capRef} rows={7} readOnly value={caption} />
          <div className="row gap wrap mt-s">
            <button type="button" className="btn small" onClick={() => void copy()}>{L('ex.copy')}</button>
            <button type="button" className="btn small ghost" onClick={() => save(new Blob([caption + '\n'], { type: 'text/plain;charset=utf-8' }), names.caption)}>{L('ex.downloadCaption')}</button>
          </div>
        </section>
      </div>
      {toast}
    </div>
  );
}
