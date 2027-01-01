'use client';
/* The editor (prototype editorView, prd.md 6.1-6.3): every photo with its editable text overlay, drawn by the shared
   renderer in the post's look. Per-slide changes of text, font, size, weight, colour, alignment, position (preset and
   a fine shift), background, opacity, shadow and highlight are stored as that slide's overrides; "apply to all" and
   "reset to the look" are explicit. Switch the post's look, or compare it side by side with another. Undo and redo.
   Everything autosaves. On phones the slide stays pinned under the top bar, swipes between slides, and the control
   tabs (Text, Type, Colour, Position, Effects) stick right under it. */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { editGeneratedAction, patchContentAction } from '@/app/actions/content';
import { formatNumber, translator, type MessageKey } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { format as formatOf } from '@/lib/content';
import type { GeneratedEditInput } from '@/lib/contentViews';
import {
  OFFSET_RANGE, applyToAll, changedSlides, countOverrides, effectiveStyle, emptyHistory, record, redo as redoH, setOverride, undo as undoH,
  type History, type OverrideKey, type SlideSnapshot, type SlideStyle,
} from '@/lib/editor';
import { ALIGNS, BODY_WEIGHTS, FONTS, FONT_CATS, HEAD_WEIGHTS, HIGHLIGHTS, POSITIONS, RANGES, TEXT_BGS, fontName, type FontDef, type RangeKey } from '@/lib/looks';
import { availableFonts, corsBlocked, drawSlide, fontsReady, isTainted, renderNoteText, sizeCanvas, type RenderNote } from '@/lib/render';
import { useToast } from '../useToast';
import { AutoGrow } from './AutoGrow';
import { FlowSteps } from './FlowSteps';
import { ReplacePhoto, photosOf, withSlidePhotos, type PhotoState } from './ReplacePhoto';
import { SaveSlideButton } from './SaveSlideButton';
import { SlideCanvas, loadPhoto } from './SlideCanvas';
import { roleLabel, titleOf } from './labels';
import type { SlidesData } from './slidesData';
import { saveLabelKey, useAutosave } from './useAutosave';
import { isTyping, useArrowKeys, useSlideParam, useSwipe } from './useSlideNav';

type Panel = 'text' | 'type' | 'colour' | 'position' | 'effects';
const PANELS: Panel[] = ['text', 'type', 'colour', 'position', 'effects'];
type Item = SlidesData['slides'][number];
type Save = GeneratedEditInput | { kind: 'look'; lookId: string };
type SegKey = 'position' | 'align' | 'textBg' | 'highlightStyle';
const SEG_LABEL: Record<SegKey, string> = { position: 'pos', align: 'align', textBg: 'textbg', highlightStyle: 'hl' };
type ColorKey = 'colorText' | 'colorSecondary' | 'highlightColor' | 'highlightTextColor' | 'bgColor' | 'colorAccent';
const STAGE_W = 432, STRIP_W = 90;

const snap = (items: Item[]): SlideSnapshot[] => items.map((s) => ({ id: s.id, heading: s.heading, body: s.body, style: s.style }));

export function EditorView({ locale, data, start }: { locale: Locale; data: SlidesData; start: number }) {
  const L = useMemo(() => translator(locale), [locale]);
  const [toast, show] = useToast();
  const [items, setItemsState] = useState<Item[]>(data.slides);
  const itemsRef = useRef(items);
  const [hist, setHist] = useState<History>(emptyHistory);
  const [i, setI] = useState(Math.min(start, data.slides.length - 1));
  const [panel, setPanel] = useState<Panel>('text');
  const [lookId, setLookId] = useState<string | null>(data.look.id);
  const [compare, setCompare] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [drawn, setDrawn] = useState(false);
  const [avail, setAvail] = useState<FontDef[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(data.photos);
  const stageRef = useRef<HTMLCanvasElement>(null), cmpRef = useRef<HTMLCanvasElement>(null);
  const stageBox = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null);

  const saver = useAutosave<Save>(async (_k, v) => (v.kind === 'look' ? (await patchContentAction(data.post.id, { lookId: v.lookId })).ok : (await editGeneratedAction(data.post.id, v)).ok));
  const f = formatOf(data.format);
  const stageH = Math.round(STAGE_W * f.h / f.w), stripH = Math.round(STRIP_W * f.h / f.w);
  const look = data.looks.find((l) => l.id === lookId) ?? data.look;
  const others = data.looks.filter((l) => l.id !== look.id);
  const cmpLook = others.find((l) => l.id === compareId) ?? others[0] ?? null;
  const cur = items[i] ?? items[0]!;
  const eff = effectiveStyle(look.style, cur.style);
  const photo = cur.mediaId ? photos[cur.mediaId] : undefined;
  const nOver = countOverrides(cur.style);
  const num = (v: number) => formatNumber(locale, v, { maximumFractionDigits: 2 });

  const setItems = useCallback((next: Item[]) => { itemsRef.current = next; setItemsState(next); }, []);
  /** Applies an edit to the slides, records it for undo and queues the saves. */
  const edit = useCallback((fn: (all: Item[]) => Item[], saves: (next: Item[]) => [string, Save][]) => {
    const before = itemsRef.current;
    const next = fn(before);
    setItems(next);
    setHist((h) => record(h, snap(before), Date.now()));
    for (const [k, v] of saves(next)) saver.put(k, v);
  }, [saver, setItems]);

  const setText = (field: 'heading' | 'body', v: string) => {
    const id = cur.id;
    edit((all) => all.map((s) => (s.id === id ? { ...s, [field]: v } : s)), (next) => {
      const s = next.find((x) => x.id === id)!;
      return [[`text:${id}`, { kind: 'slide', id, heading: s.heading, body: s.body }]];
    });
  };
  const setStyle = <K extends OverrideKey>(k: K, v: SlideStyle[K]) => {
    const id = cur.id;
    edit((all) => all.map((s) => (s.id === id ? { ...s, style: setOverride(s.style, look.style, k, v) } : s)), (next) => {
      const s = next.find((x) => x.id === id)!;
      return [[`style:${id}`, { kind: 'slideStyle', id, style: s.style }]];
    });
  };
  const resetSlide = () => {
    const id = cur.id;
    edit((all) => all.map((s) => (s.id === id ? { ...s, style: {} } : s)), () => [[`style:${id}`, { kind: 'slideStyle', id, style: {} }]]);
    show(L('ed.resetDone'));
  };
  const applyAll = async () => {
    if (!window.confirm(`${L('ed.applyConfirm', { n: nOver })} ${L('ed.applyConfirm2', { n: items.length })}`)) return;
    setBusy(true);
    await saver.flush();
    const r = await editGeneratedAction(data.post.id, { kind: 'styleToAll', id: cur.id }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { show(L('ed.err.apply'), true); return; }
    edit((all) => applyToAll(all, cur.id), () => []);
    show(L('ed.applied'));
  };
  /* Undo / redo: restore a snapshot and save the slides that differ. */
  const restore = (state: SlideSnapshot[]) => {
    const now = snap(itemsRef.current);
    const byId = new Map(state.map((s) => [s.id, s]));
    const next = itemsRef.current.map((s) => { const o = byId.get(s.id); return o ? { ...s, heading: o.heading, body: o.body, style: o.style } : s; });
    setItems(next);
    for (const ch of changedSlides(now, state)) {
      const s = next.find((x) => x.id === ch.id)!;
      if (ch.text) saver.put(`text:${s.id}`, { kind: 'slide', id: s.id, heading: s.heading, body: s.body });
      if (ch.style) saver.put(`style:${s.id}`, { kind: 'slideStyle', id: s.id, style: s.style });
    }
  };
  const undo = () => { const r = undoH(hist, snap(itemsRef.current)); if (r) { setHist(r.history); restore(r.state); } };
  const redo = () => { const r = redoH(hist, snap(itemsRef.current)); if (r) { setHist(r.history); restore(r.state); } };
  const undoRef = useRef({ undo, redo });
  useEffect(() => { undoRef.current = { undo, redo }; });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || isTyping(e.target)) return; // text fields keep their own undo
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) undoRef.current.redo(); else undoRef.current.undo(); }
      if (k === 'y') { e.preventDefault(); undoRef.current.redo(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const changeLook = async (id: string) => {
    const prev = lookId;
    const name = data.looks.find((l) => l.id === id)?.name ?? '';
    setLookId(id);
    const r = await patchContentAction(data.post.id, { lookId: id }).catch(() => null);
    if (!r?.ok) { setLookId(prev); show(L('ed.err.look'), true); return; }
    show(L('ed.nowUsing', { name }));
  };

  /* Another photo on a slide: only the photo links change (not part of undo; the server has already saved it). */
  const photoChanged = (state: PhotoState) => { setItems(withSlidePhotos(itemsRef.current, state)); setPhotos(photosOf(state.media)); };
  const exportable = items.filter((s) => !(s.mediaId && photos[s.mediaId]?.video));
  const exportIndex = exportable.findIndex((s) => s.id === cur.id);

  const go = useCallback((dir: 1 | -1) => setI((x) => Math.min(itemsRef.current.length - 1, Math.max(0, x + dir))), []);
  useArrowKeys(go);
  useSlideParam(i);
  const swipe = useSwipe(go);

  /* Which device fonts can draw Romanian letters: measured once in the browser. */
  useEffect(() => { const id = requestAnimationFrame(() => setAvail(availableFonts())); return () => cancelAnimationFrame(id); }, []);

  /* The stage (and the comparison): redrawn on the next frame after any change. */
  const drawKey = JSON.stringify([cur.heading, cur.body, eff, photo?.url ?? null, photo?.video ?? false, compare, cmpLook?.id ?? null, cmpLook ? effectiveStyle(cmpLook.style, cur.style) : null]);
  const cmpStyle = cmpLook ? effectiveStyle(cmpLook.style, cur.style) : null;
  useEffect(() => {
    let live = true;
    const raf = requestAnimationFrame(() => {
      void Promise.all([fontsReady(eff, ...(compare && cmpStyle ? [cmpStyle] : [])), photo?.url ? loadPhoto(photo.url) : Promise.resolve(null)]).then(async ([, img]) => {
        const cv = stageRef.current;
        if (!live || !cv) return;
        sizeCanvas(cv, STAGE_W, stageH);
        const opts = photo?.video ? { placeholder: L('new.video') } : {};
        const r = drawSlide(cv, img, { heading: cur.heading, body: cur.body }, eff, opts);
        const c2 = cmpRef.current;
        if (compare && cmpStyle && c2) { sizeCanvas(c2, STAGE_W, stageH); drawSlide(c2, img, { heading: cur.heading, body: cur.body }, cmpStyle, opts); }
        const out = r.notes.map((n: RenderNote) => renderNoteText(L, locale, n));
        if (!cur.mediaId) out.push(L('ed.noPhoto'));
        else if (photo?.url && !img) out.push(L((await corsBlocked(photo.url)) ? 'ed.tainted' : 'ed.photoFailed'));
        else if (img && isTainted(cv)) out.push(L('ed.tainted'));
        if (!live) return;
        setNotes((p) => (p.join('\n') === out.join('\n') ? p : out));
        setDrawn(true);
      });
    });
    return () => { live = false; cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawKey covers every input of the drawing
  }, [drawKey, stageH, L, locale]);

  /* Phones: the pinned stage's height, so the sticky control tabs sit right under it. */
  useEffect(() => {
    const st = stageBox.current, h = host.current;
    if (!st || !h || typeof ResizeObserver === 'undefined') return;
    const set = () => h.style.setProperty('--stage-h', getComputedStyle(st).position === 'sticky' ? `${st.offsetHeight}px` : '0px');
    const ro = new ResizeObserver(set); ro.observe(st); set();
    return () => ro.disconnect();
  }, []);

  /* Controls as render helpers (not components), so inputs keep focus while dragging or typing. */
  const ov = (k: OverrideKey) => (k in cur.style ? <span className="ov" title={L('ed.ovTitle')}> · {L('ed.ov')}</span> : null);
  const range = (k: RangeKey | 'offsetY', label: string, unit = '', hint?: string) => {
    const r = k === 'offsetY' ? OFFSET_RANGE : RANGES[k];
    const v = eff[k];
    return (
      <div className="field range" key={k}>
        <label htmlFor={`e_${k}`}>{label} <output htmlFor={`e_${k}`}>{k === 'offsetY' && v > 0 ? '+' : ''}{num(v)}{unit}</output>{ov(k)}</label>
        <input type="range" id={`e_${k}`} min={r.min} max={r.max} step={r.step} value={v} aria-describedby={hint ? `e_${k}_h` : undefined}
          onChange={(e) => setStyle(k, Number(e.target.value))} />
        {hint ? <p className="hint" id={`e_${k}_h`}>{hint}</p> : null}
      </div>
    );
  };
  const seg = <K extends SegKey>(k: K, label: string, opts: readonly SlideStyle[K][]) => (
    <fieldset className="seg" key={k}><legend>{label}{ov(k)}</legend>
      {opts.map((v) => (
        <label key={String(v)}><input type="radio" name={`es_${k}`} value={String(v)} checked={eff[k] === v} onChange={() => setStyle(k, v)} /><span>{L(`${SEG_LABEL[k]}.${String(v)}` as MessageKey)}</span></label>
      ))}
    </fieldset>
  );
  const check = (k: 'uppercase' | 'border' | 'legibility' | 'headStyle', label: string) => (
    <label className="switch-row" key={k}>
      <input type="checkbox" checked={k === 'headStyle' ? eff.headStyle === 'italic' : eff[k]}
        onChange={(e) => (k === 'headStyle' ? setStyle('headStyle', e.target.checked ? 'italic' : 'normal') : setStyle(k, e.target.checked))} /> <span>{label}{ov(k)}</span>
    </label>
  );
  const color = (k: ColorKey, label: string) => (
    <div className="field color" key={k}>
      <label htmlFor={`e_${k}`}>{label}{ov(k)}</label>
      <input type="color" id={`e_${k}`} value={eff[k]} onChange={(e) => setStyle(k, e.target.value.toLowerCase())} /><code>{eff[k]}</code>
    </div>
  );
  const weight = (k: 'headWeight' | 'bodyWeight', label: string, opts: readonly number[]) => (
    <div className="field" key={k}>
      <label htmlFor={`e_${k}`}>{label}{ov(k)}</label>
      <select id={`e_${k}`} value={eff[k]} onChange={(e) => setStyle(k, Number(e.target.value))}>
        {(opts.includes(eff[k]) ? opts : [...opts, eff[k]].sort()).map((w) => <option key={w} value={w}>{w}</option>)}
      </select>
    </div>
  );
  const fonts = avail ?? FONTS.filter((x) => x.bundled);
  const fontSel = (k: 'fontPrimary' | 'fontSecondary', label: string) => (
    <div className="field" key={k}>
      <label htmlFor={`e_${k}`}>{label}{ov(k)}</label>
      <select id={`e_${k}`} value={eff[k]} onChange={(e) => setStyle(k, e.target.value)}>
        {FONT_CATS.map((cat) => {
          const list = fonts.filter((x) => x.cat === cat);
          return list.length ? <optgroup key={cat} label={L(`fontcat.${cat}` as MessageKey)}>{list.map((x) => <option key={x.name} value={x.value}>{x.name}</option>)}</optgroup> : null;
        })}
        {fonts.some((x) => x.value === eff[k]) ? null : <option value={eff[k]}>{fontName(eff[k])}</option>}
      </select>
    </div>
  );
  const fs = (p: Panel, legend: string, children: ReactNode) => (
    <fieldset data-p={p} className={panel === p ? 'on' : undefined} id={`ep_${p}`}><legend>{legend}</legend>{children}</fieldset>
  );

  const saveKey = saveLabelKey(saver.status);
  const title = titleOf(L, data.title);
  return (
    <div className="page wide">
      <FlowSteps L={L} post={data.post} current="editor" />
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="muted ed-meta">
            <span className={saver.status === 'error' ? 'field-error' : undefined} role="status" aria-live="polite">{saveKey ? L(saveKey) : L('common.savedAuto')}</span>
            {data.looks.length ? (
              <span className="ed-look">
                <label htmlFor="ed-look">{L('ed.lookFor')}</label>
                <select id="ed-look" value={look.id ?? ''} onChange={(e) => void changeLook(e.target.value)}>
                  {data.looks.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </span>
            ) : <span>{L('ed.builtIn')} · {L('ed.noLooks')} <Link href="/looks">{L('ed.makeLook')}</Link></span>}
          </p>
        </div>
        <div className="row gap wrap">
          <button type="button" className="btn ghost" onClick={undo} disabled={!hist.past.length} aria-keyshortcuts="Control+Z Meta+Z">{L('ed.undo')}</button>
          <button type="button" className="btn ghost" onClick={redo} disabled={!hist.future.length} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">{L('ed.redo')}</button>
          <button type="button" className="btn ghost" aria-pressed={compare} onClick={() => setCompare((x) => !x)}>{L(compare ? 'ed.hideCompare' : 'ed.compare')}</button>
          <Link className="btn ghost" href={`/studio/${data.post.id}/preview?slide=${i + 1}`} onClick={() => void saver.flush()}>{L('ed.previewCarousel')}</Link>
          <Link className="btn primary" href={`/studio/${data.post.id}/export`} onClick={() => void saver.flush()}>{L('step.export')}</Link>
        </div>
      </header>
      {data.mediaChanged ? <div className="callout warn">{L('ed.mediaChanged')} <Link href={`/studio/${data.post.id}/content`}>{L('ed.toContent')}</Link></div> : null}

      <div className="editor" ref={host}>
        <nav className="strip" aria-label={L('ed.slides')}>
          {items.map((s, j) => {
            const ph = s.mediaId ? photos[s.mediaId] : undefined;
            return (
              <button type="button" key={s.id} className={`strip-item${j === i ? ' on' : ''}`} aria-current={j === i ? 'true' : undefined}
                aria-label={L('ed.showSlide', { i: j + 1, role: roleLabel(L, s.role) })} onClick={() => setI(j)}>
                <SlideCanvas src={ph?.url ?? null} style={effectiveStyle(look.style, s.style)} heading={s.heading} body={s.body} width={STRIP_W} height={stripH}
                  placeholder={ph?.video ? L('new.video') : undefined} />
                <span className="small">{j + 1} · {roleLabel(L, s.role)}{countOverrides(s.style) ? ' •' : ''}</span>
              </button>
            );
          })}
        </nav>

        <section className="stage" ref={stageBox} aria-label={L('ed.slideOf', { i: i + 1, n: items.length })}>
          <div className={compare ? 'compare' : undefined}>
            <figure>
              <canvas ref={stageRef} width={STAGE_W} height={stageH} className="stage-canvas look-canvas" data-ready={drawn ? '1' : undefined}
                role="img" aria-label={L('ed.preview', { i: i + 1, text: cur.heading.replace(/\*/g, '') })} {...swipe} />
              {compare && cmpLook ? <figcaption>{L('ed.current', { name: look.name ?? L('ed.builtIn') })}</figcaption> : null}
            </figure>
            {compare ? (cmpLook ? (
              <figure>
                <canvas ref={cmpRef} width={STAGE_W} height={stageH} className="stage-canvas look-canvas" data-ready={drawn ? '1' : undefined} aria-hidden="true" {...swipe} />
                <figcaption>
                  <label htmlFor="cmpSel" className="sr-only">{L('ed.compareWith')}</label>
                  <select id="cmpSel" value={cmpLook.id} onChange={(e) => setCompareId(e.target.value)}>
                    {others.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  <button type="button" className="btn small" onClick={() => { void changeLook(cmpLook.id); setCompare(false); }}>{L('ed.useLook')}</button>
                </figcaption>
              </figure>
            ) : <p className="muted small">{L('ed.saveAnother')}</p>) : null}
          </div>
          <div className="row between stage-nav">
            <button type="button" className="btn small ghost" onClick={() => go(-1)} disabled={i === 0}>← {L('ed.prev')}</button>
            <span className="muted small" aria-live="polite">{L('ed.slideOf', { i: i + 1, n: items.length })} · {roleLabel(L, cur.role)}</span>
            <button type="button" className="btn small ghost" onClick={() => go(1)} disabled={i === items.length - 1}>{L('ed.next')} →</button>
          </div>
          <div className="row gap wrap stage-actions">
            {exportIndex >= 0 ? (
              <SaveSlideButton L={L} postId={data.post.id} title={data.title} format={data.format} look={look.style} slide={cur} index={exportIndex} onMessage={show} />
            ) : null}
            <ReplacePhoto L={L} postId={data.post.id} slideId={cur.id} n={i + 1} currentMediaId={cur.mediaId} photos={photos} onReplaced={photoChanged} onMessage={show} className="btn small ghost" />
          </div>
          <div className="notes" aria-live="polite">{notes.map((n) => <p key={n} className="note small">{n}</p>)}</div>
        </section>

        <form className="controls" noValidate aria-label={L('ed.editSlide', { i: i + 1 })} onSubmit={(e) => e.preventDefault()}>
          <div className="ctl-tabs" role="group" aria-label={L('ed.showControls')}>
            {PANELS.map((p) => (
              <button type="button" key={p} className={`tab${panel === p ? ' on' : ''}`} aria-pressed={panel === p} aria-controls={`ep_${p}`} onClick={() => setPanel(p)}>{L(`ed.panel.${p}` as MessageKey)}</button>
            ))}
          </div>
          {fs('text', L('ed.panel.text'), (
            <>
              <label htmlFor="e_heading">{L('ed.heading')}</label>
              <AutoGrow id="e_heading" value={cur.heading} maxLength={600} onValue={(v) => setText('heading', v)} />
              <label htmlFor="e_body" className="mt-s">{L('ed.body')}</label>
              <AutoGrow id="e_body" value={cur.body} maxLength={1200} placeholder={L('gen.bodyPh')} onValue={(v) => setText('body', v)} />
              <p className="hint">{L('common.asteriskHint')}</p>
            </>
          ))}
          <div className="ctl-scope">
            <p className="scope small" aria-live="polite">{nOver ? L('ed.overrides', { n: nOver }) : L('ed.scope')}</p>
            <div className="row gap wrap">
              <button type="button" className="btn small" onClick={() => void applyAll()} disabled={!nOver || busy || items.length < 2}>{L('ed.applyAll')}</button>
              <button type="button" className="btn small ghost" onClick={resetSlide} disabled={!nOver || busy}>{L('ed.reset')}</button>
            </div>
          </div>
          {fs('type', L('ed.panel.type'), (
            <>
              {fontSel('fontPrimary', L('ed.headFont'))}
              {fontSel('fontSecondary', L('ed.bodyFont'))}
              <div className="two">{weight('headWeight', L('ed.headWeight'), HEAD_WEIGHTS)}{weight('bodyWeight', L('lb.bodyWeight'), BODY_WEIGHTS)}</div>
              {range('headSize', L('ed.headSize'), 'px')}{range('bodySize', L('lb.bodySize'), 'px')}
              {check('headStyle', L('ed.italic'))}{check('uppercase', L('ed.caps'))}
              {range('lineHeight', L('lb.lineHeight'))}{range('letterSpacing', L('lb.letterSpacing'), 'px')}
            </>
          ))}
          {fs('colour', L('ed.panel.colour'), (
            <div className="colors">
              {color('colorText', L('ed.c.heading'))}{color('colorSecondary', L('ed.c.body'))}{color('highlightColor', L('ed.c.highlight'))}
              {color('highlightTextColor', L('ed.c.onMarker'))}{color('bgColor', L('ed.c.bg'))}{color('colorAccent', L('ed.c.frame'))}
            </div>
          ))}
          {fs('position', L('ed.panel.position'), (
            <>
              {seg('position', L('ed.vertical'), POSITIONS)}
              {range('offsetY', L('ed.fine'), '%', L('ed.fineHint'))}
              {seg('align', L('common.alignment'), ALIGNS)}
              {range('margin', L('common.margins'), 'px')}{range('gap', L('ed.spacing'), 'px')}
            </>
          ))}
          {fs('effects', L('ed.panel.effects'), (
            <>
              {seg('textBg', L('lb.textBg'), TEXT_BGS)}
              {range('bgOpacity', L('lb.bgOpacity'))}{range('padding', L('lb.padding'), 'px')}{range('radius', L('lb.radius'), 'px')}
              {range('shadow', L('lb.shadow'))}
              {seg('highlightStyle', L('lb.hlStyle'), HIGHLIGHTS)}
              {check('border', L('lb.border'))}{check('legibility', L('common.legibility'))}
            </>
          ))}
        </form>
      </div>
      <p className="muted small ed-tip">{L('ed.swipe')}</p>
      {toast}
    </div>
  );
}

