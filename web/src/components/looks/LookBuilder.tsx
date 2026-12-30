'use client';
/* The Look builder (prototype lookBuilder): tabs for fonts, colours, text style, layout and details; a live preview
   (on phones the main preview stays pinned under the top bar); shuffle with locks; sample photos; combinations to
   try; save with a stale-write check. Everything is drawn by the shared renderer in src/lib/render. */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { saveLookAction, type LookFail } from '@/app/actions/looks';
import { formatNumber, timeAgo, translator, type MessageKey } from '@/i18n';
import type { Locale } from '@/i18n/config';
import {
  ALIGNS, BODY_WEIGHTS, FONTS, FONT_CATS, HEAD_WEIGHTS, HIGHLIGHTS, LOOK_CATEGORIES, PAIRINGS, PALETTES, POSITIONS, RANGES, TEXT_BGS, TREATMENTS,
  applyPart, categoryLabel, detachedPart, pairingName, paletteName, shuffleLook, treatmentDesc, treatmentName,
  type FontCat, type FontDef, type LookCategory, type LookData, type LookParts, type LookStyle, type RangeKey, type StyleKey,
} from '@/lib/looks';
import {
  availableFonts, contrastHex, contrastVerdict, drawSlide, fontsReady, paletteFromPixels, photoPixels, renderNoteText, sceneImage, sizeCanvas,
  type RenderNote, type Scene,
} from '@/lib/render';
import { useToast } from '../useToast';
import { FontText } from './FontText';
import { LookCanvas } from './LookCanvas';
import { lookErrorText } from './Starters';
import { Swatches } from './Swatches';

type Draft = { name: string; category: LookCategory; parts: LookParts; style: LookStyle };
type Tab = 'fonts' | 'colours' | 'style' | 'layout' | 'details';
const TABS: Tab[] = ['fonts', 'colours', 'style', 'layout', 'details'];
const PHOTOS: [Scene, MessageKey][] = [['sunrise', 'lb.photo.bright'], ['alarm', 'lb.photo.dark'], ['pool', 'lb.photo.busy'], ['towel', 'lb.photo.warm']];
type ColorKey = 'colorText' | 'colorSecondary' | 'colorAccent' | 'bgColor' | 'highlightColor' | 'highlightTextColor';
type SegKey = 'position' | 'align' | 'textBg' | 'highlightStyle';
const SEG_LABEL: Record<SegKey, string> = { position: 'pos', align: 'align', textBg: 'textbg', highlightStyle: 'hl' };
const MAIN = { w: 432, h: 540 }, SIDE = { w: 216, h: 270 };

export function LookBuilder({ locale, look, isDefault }: { locale: Locale; look: LookData; isDefault: boolean }) {
  const L = useMemo(() => translator(locale), [locale]);
  const initial = useMemo<Draft>(() => ({ name: look.name, category: look.category, parts: look.parts, style: look.style }), [look]);
  const [saved, setSaved] = useState<{ draft: Draft; updatedAt: string }>({ draft: initial, updatedAt: look.updatedAt });
  const [d, setD] = useState<Draft>(initial);
  const [tab, setTab] = useState<Tab>('fonts');
  const [fontTarget, setFontTarget] = useState<'head' | 'body'>('head');
  const [fontCat, setFontCat] = useState<'all' | FontCat>('all');
  const [fontQuery, setFontQuery] = useState('');
  const [locks, setLocks] = useState({ fonts: false, colours: false, style: false });
  const [photo, setPhoto] = useState<Scene>('pool');
  const [pvText, setPvText] = useState(() => L('sample.head'));
  const [avail, setAvail] = useState<FontDef[] | null>(null);
  const [notes, setNotes] = useState<RenderNote[]>([]);
  const [drawn, setDrawn] = useState(false);
  const [miniStyle, setMiniStyle] = useState(d.style);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<LookFail['error'] | null>(null);
  const [nameErr, setNameErr] = useState(false);
  const [toast, show] = useToast();
  const mainRef = useRef<HTMLCanvasElement>(null), aRef = useRef<HTMLCanvasElement>(null), bRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLElement>(null), editorRef = useRef<HTMLDivElement>(null), tabsRef = useRef<HTMLDivElement>(null);
  const s = d.style;
  const dirty = JSON.stringify(d) !== JSON.stringify(saved.draft);

  /* Which device fonts can draw Romanian letters: measured once in the browser. */
  useEffect(() => { const id = requestAnimationFrame(() => setAvail(availableFonts())); return () => cancelAnimationFrame(id); }, []);

  /* The live preview: main, plus two more photos on wider screens. */
  useEffect(() => {
    let live = true;
    void fontsReady(s).then(() => {
      if (!live) return;
      const m = mainRef.current, a = aRef.current, b = bRef.current;
      if (!m || !a || !b) return;
      sizeCanvas(m, MAIN.w, MAIN.h); sizeCanvas(a, SIDE.w, SIDE.h); sizeCanvas(b, SIDE.w, SIDE.h);
      const r = drawSlide(m, sceneImage(photo), { heading: pvText, body: L('sample.body') }, s);
      drawSlide(a, sceneImage('sunrise'), { heading: pvText }, s);
      drawSlide(b, sceneImage('alarm'), { heading: pvText }, s);
      setNotes((prev) => (JSON.stringify(prev) === JSON.stringify(r.notes) ? prev : r.notes));
      setDrawn(true);
    });
    return () => { live = false; };
  }, [s, photo, pvText, L]);

  /* The small previews (text styles, combinations) follow a moment later, not on every slider step. */
  useEffect(() => { const t = setTimeout(() => setMiniStyle(s), 220); return () => clearTimeout(t); }, [s]);

  /* Phones: the pinned preview's height, so the sticky tabs sit right under it. */
  useEffect(() => {
    const st = stageRef.current, host = editorRef.current;
    if (!st || !host || typeof ResizeObserver === 'undefined') return;
    const set = () => host.style.setProperty('--stage-h', getComputedStyle(st).position === 'sticky' ? `${st.offsetHeight}px` : '0px');
    const ro = new ResizeObserver(set); ro.observe(st); set();
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const fonts = avail ?? FONTS.filter((f) => f.bundled);
  const ok = (v: unknown) => fonts.some((f) => f.value === v);
  const pairs = PAIRINGS.filter((x) => ok(x.style.fontPrimary) && ok(x.style.fontSecondary));
  const targetKey = fontTarget === 'head' ? 'fontPrimary' : 'fontSecondary';
  const q = fontQuery.trim().toLowerCase();
  const fontList = fonts.filter((f) => (fontCat === 'all' || f.cat === fontCat) && (!q || f.name.toLowerCase().includes(q)));
  const num = (v: number) => formatNumber(locale, v, { maximumFractionDigits: 2 });

  const setStyle = <K extends StyleKey>(k: K, v: LookStyle[K]) => setD((p) => {
    const part = detachedPart(k);
    return { ...p, style: { ...p.style, [k]: v }, parts: part ? { ...p.parts, [part]: null } : p.parts };
  });
  const takePart = (kind: keyof LookParts, id: string) => setD((p) => ({ ...p, ...applyPart(p.style, p.parts, kind, id) }));
  const shuffle = () => setD((p) => ({ ...p, ...shuffleLook(p.style, p.parts, locks, pairs) }));
  const fromPhoto = () => {
    const px = photoPixels(sceneImage(photo));
    if (!px) return;
    const pal = paletteFromPixels(px);
    setD((p) => ({ ...p, style: { ...p.style, ...pal }, parts: { ...p.parts, palette: null } }));
    show(L('lb.fromPhotoDone'));
  };
  const swap = () => setD((p) => ({ ...p, style: { ...p.style, colorText: p.style.bgColor, bgColor: p.style.colorText, textBg: p.style.textBg === 'none' ? 'box' : p.style.textBg }, parts: { ...p.parts, palette: null } }));
  const discard = () => { setD(saved.draft); setNameErr(false); setError(null); };

  const save = async () => {
    const name = d.name.trim();
    if (!name) {
      setTab('details'); setNameErr(true);
      requestAnimationFrame(() => document.getElementById('f_name')?.focus());
      return;
    }
    setSaving(true); setError(null);
    const next = { ...d, name };
    const r = await saveLookAction(look.id, { ...next, seenUpdatedAt: saved.updatedAt }).catch(() => null);
    setSaving(false);
    if (r?.ok) { setD(next); setSaved({ draft: next, updatedAt: r.updatedAt }); show(L('lb.saved')); return; }
    const e = r ? r.error : 'generic';
    setError(e);
    if (e !== 'stale') show(lookErrorText(L, e), true);
  };

  const leave = (e: MouseEvent) => { if (dirty && !window.confirm(L('lb.leave'))) e.preventDefault(); };
  const pickTab = (t: Tab, focus = false) => { setTab(t); if (focus) requestAnimationFrame(() => document.getElementById(`bt_${t}`)?.focus()); };
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = TABS.indexOf(tab);
    pickTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!, true);
  };

  /* Controls, as render helpers (not components, so inputs keep focus while dragging or typing). */
  const range = (k: RangeKey, label: string, unit = '') => (
    <div className="field range" key={k}>
      <label htmlFor={`r_${k}`}>{label} <output htmlFor={`r_${k}`}>{num(s[k])}{unit}</output></label>
      <input type="range" id={`r_${k}`} min={RANGES[k].min} max={RANGES[k].max} step={RANGES[k].step} value={s[k]} onChange={(e) => setStyle(k, Number(e.target.value))} />
    </div>
  );
  const seg = <K extends SegKey>(k: K, label: string, opts: readonly LookStyle[K][]) => (
    <fieldset className="seg" key={k}><legend>{label}</legend>
      {opts.map((v) => (
        <label key={String(v)}><input type="radio" name={`sg_${k}`} value={String(v)} checked={s[k] === v} onChange={() => setStyle(k, v)} /><span>{L(`${SEG_LABEL[k]}.${String(v)}` as MessageKey)}</span></label>
      ))}
    </fieldset>
  );
  const check = (k: 'uppercase' | 'border' | 'legibility' | 'headStyle', label: string) => (
    <label className="switch-row" key={k}>
      <input type="checkbox" checked={k === 'headStyle' ? s.headStyle === 'italic' : s[k]} onChange={(e) => (k === 'headStyle' ? setStyle('headStyle', e.target.checked ? 'italic' : 'normal') : setStyle(k, e.target.checked))} /> <span>{label}</span>
    </label>
  );
  const color = (k: ColorKey, label: string) => (
    <div className="field color" key={k}>
      <label htmlFor={`c_${k}`}>{label}</label>
      <input type="color" id={`c_${k}`} value={s[k]} onChange={(e) => setStyle(k, e.target.value.toLowerCase())} /><code>{s[k]}</code>
    </div>
  );
  const weight = (k: 'headWeight' | 'bodyWeight', label: string, opts: readonly number[]) => (
    <div className="field" key={k}>
      <label htmlFor={`w_${k}`}>{label}</label>
      <select id={`w_${k}`} value={s[k]} onChange={(e) => setStyle(k, Number(e.target.value))}>
        {(opts.includes(s[k]) ? opts : [...opts, s[k]].sort()).map((w) => <option key={w} value={w}>{w}</option>)}
      </select>
    </div>
  );

  let panel: ReactNode;
  if (tab === 'fonts') {
    const hidden = avail ? FONTS.length - avail.length : 0;
    panel = (
      <>
        <h3 className="h4">{L('lb.pairings')}</h3><p className="muted small">{L('lb.pairingsHint')}</p>
        <div className="pair-grid">
          {pairs.map((x) => (
            <button type="button" key={x.id} className={`pair${d.parts.pairing === x.id ? ' on' : ''}`} aria-pressed={d.parts.pairing === x.id} onClick={() => takePart('pairing', x.id)}>
              <FontText className="pair-head" family={x.style.fontPrimary ?? ''} weight={x.style.headWeight} italic={x.style.headStyle === 'italic'}>{x.style.uppercase ? 'AA' : 'Aa'} {pairingName(L, x.id)}</FontText>
              <FontText className="pair-body" family={x.style.fontSecondary ?? ''}>{x.head} + {x.body}</FontText>
            </button>
          ))}
        </div>
        <h3 className="h4 mt-l">{L('lb.eachFont')}</h3>
        <fieldset className="seg"><legend>{L('lb.fontFor')}</legend>
          {(['head', 'body'] as const).map((v) => (
            <label key={v}><input type="radio" name="ft" value={v} checked={fontTarget === v} onChange={() => setFontTarget(v)} /><span>{L(v === 'head' ? 'lb.fontHead' : 'lb.fontBody')}</span></label>
          ))}
        </fieldset>
        <div className="font-filter">
          <label htmlFor="fq" className="sr-only">{L('lb.searchFonts')}</label>
          <input id="fq" type="search" autoComplete="off" placeholder={L('lb.searchN', { n: fonts.length })} value={fontQuery} onChange={(e) => setFontQuery(e.target.value)} />
          <div className="chips">
            {(['all', ...FONT_CATS] as const).map((c) => (
              <button type="button" key={c} className={`chip${fontCat === c ? ' on' : ''}`} aria-pressed={fontCat === c} onClick={() => setFontCat(c)}>{c === 'all' ? L('common.all') : L(`fontcat.${c}` as MessageKey)}</button>
            ))}
          </div>
        </div>
        <div className="font-list" role="radiogroup" aria-label={L(fontTarget === 'head' ? 'lb.headFont' : 'lb.bodyFont')}>
          {fontList.length ? fontList.map((f) => (
            <label key={f.name} className={`font-opt${s[targetKey] === f.value ? ' on' : ''}`}>
              <input type="radio" name="fontpick" value={f.value} checked={s[targetKey] === f.value} onChange={() => setStyle(targetKey, f.value)} />
              <FontText className="font-sample" family={f.value}>{f.name}</FontText>
              <span className="muted small">{L(`fontcat.${f.cat}` as MessageKey)}{f.bundled ? '' : ' · Mac'}</span>
            </label>
          )) : <p className="muted small">{L('lb.noFonts')}</p>}
        </div>
        <p className="hint">{avail ? <>{hidden ? L('lb.hiddenFonts', { n: hidden }) + ' ' : ''}{L('lb.macFonts')}</> : L('lb.fontsLoading')}</p>
        <div className="two">{weight('headWeight', L('lb.headWeight'), HEAD_WEIGHTS)}{weight('bodyWeight', L('lb.bodyWeight'), BODY_WEIGHTS)}</div>
        {check('headStyle', L('lb.italicHook'))}{check('uppercase', L('lb.capsHook'))}
        {range('headSize', L('lb.headSize'), 'px')}{range('bodySize', L('lb.bodySize'), 'px')}{range('letterSpacing', L('lb.letterSpacing'), 'px')}{range('lineHeight', L('lb.lineHeight'))}
      </>
    );
  } else if (tab === 'colours') {
    const ratio = contrastHex(s.colorText, s.bgColor);
    const v = contrastVerdict(ratio);
    panel = (
      <>
        <h3 className="h4">{L('lb.palettes')}</h3>
        <div className="pal-grid">
          {PALETTES.map((x) => (
            <button type="button" key={x.id} className={`pal${d.parts.palette === x.id ? ' on' : ''}`} aria-pressed={d.parts.palette === x.id} onClick={() => takePart('palette', x.id)}>
              <Swatches className="pal-sw" size={24} overlap={12} colors={[x.style.bgColor, x.style.colorText, x.style.colorAccent, x.style.highlightColor]} />
              <span className="small">{paletteName(L, x.id)}</span>
            </button>
          ))}
        </div>
        <div className="row gap wrap mt">
          <button type="button" className="btn small" onClick={fromPhoto}>{L('lb.fromPhoto')}</button>
          <button type="button" className="btn small ghost" onClick={swap}>{L('lb.swap')}</button>
        </div>
        <h3 className="h4 mt-l">{L('lb.fineTune')}</h3>
        <div className="colors">
          {color('colorText', L('lb.c.hook'))}{color('colorSecondary', L('lb.c.body'))}{color('colorAccent', L('lb.c.accent'))}
          {color('bgColor', L('lb.c.bg'))}{color('highlightColor', L('lb.c.highlight'))}{color('highlightTextColor', L('lb.c.onMarker'))}
        </div>
        <p className="hint mt">{L('lb.contrast')} <strong>{formatNumber(locale, ratio, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}:1 · {L(v === 'good' ? 'lb.crGood' : v === 'large' ? 'lb.crLarge' : 'lb.crLow')}</strong></p>
      </>
    );
  } else if (tab === 'style') {
    panel = (
      <>
        <h3 className="h4">{L('lb.styles')}</h3><p className="muted small">{L('lb.stylesHint')}</p>
        <div className="tr-grid">
          {TREATMENTS.map((x) => (
            <button type="button" key={x.id} className={`tr${d.parts.treatment === x.id ? ' on' : ''}`} aria-pressed={d.parts.treatment === x.id} onClick={() => takePart('treatment', x.id)}>
              <LookCanvas style={{ ...miniStyle, ...x.style, bgColor: miniStyle.bgColor }} scene={photo} heading={L('sample.short')} width={120} height={150} />
              <strong className="small">{treatmentName(L, x.id)}</strong><span className="muted small">{treatmentDesc(L, x.id)}</span>
            </button>
          ))}
        </div>
        <h3 className="h4 mt-l">{L('lb.fineTune')}</h3>
        {seg('textBg', L('lb.textBg'), TEXT_BGS)}
        {range('bgOpacity', L('lb.bgOpacity'))}{range('radius', L('lb.radius'), 'px')}{range('padding', L('lb.padding'), 'px')}
        {seg('highlightStyle', L('lb.hlStyle'), HIGHLIGHTS)}
        <p className="hint">{L('common.asteriskHint')}</p>
        {range('shadow', L('lb.shadow'))}{check('border', L('lb.border'))}{check('legibility', L('common.legibility'))}
      </>
    );
  } else if (tab === 'layout') {
    panel = (
      <>
        {seg('position', L('lb.position'), POSITIONS)}{seg('align', L('common.alignment'), ALIGNS)}
        {range('margin', L('common.margins'), 'px')}{range('gap', L('lb.gap'), 'px')}{range('headSize', L('lb.headSize'), 'px')}{range('bodySize', L('lb.bodySize'), 'px')}
      </>
    );
  } else {
    panel = (
      <>
        <div className="field">
          <label htmlFor="f_name">{L('lb.name')}</label>
          <input id="f_name" value={d.name} maxLength={80} aria-invalid={nameErr || undefined} aria-describedby={nameErr ? 'f_name_err' : undefined}
            onChange={(e) => { const v = e.target.value; setD((p) => ({ ...p, name: v })); if (v.trim()) setNameErr(false); }} />
          {nameErr ? <p className="field-error" id="f_name_err">{L('lb.nameErr')}</p> : null}
        </div>
        <div className="field">
          <label htmlFor="f_cat">{L('lb.usedFor')}</label>
          <select id="f_cat" value={d.category} onChange={(e) => { const v = e.target.value as LookCategory; setD((p) => ({ ...p, category: v })); }}>
            {LOOK_CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(L, c)}</option>)}
          </select>
        </div>
        <p className="muted small">{L('lb.detailsHint')}</p>
      </>
    );
  }

  const pals = PALETTES.filter((x) => x.id !== d.parts.palette).slice(0, 6);
  const prs = pairs.filter((x) => x.id !== d.parts.pairing).slice(0, 6);
  const title = d.name.trim() || saved.draft.name;
  return (
    <div className="page wide">
      <header className="page-head">
        <div>
          <Link href="/looks" className="back" onClick={leave}>← {L('look.plural')}</Link>
          <h1>{title}</h1>
          <p className="muted look-head-tags" aria-live="polite">
            {isDefault ? <span className="tag">{L('lb.default')}</span> : null}
            <span suppressHydrationWarning>{dirty ? L('common.unsaved') : L('common.savedAgo', { ago: timeAgo(locale, saved.updatedAt) })}</span>
          </p>
        </div>
        <div className="row gap wrap">
          <button type="button" className="btn ghost" onClick={shuffle} title={L('lb.shuffleTitle')}>{L('lb.shuffle')}</button>
          <button type="button" className="btn ghost" onClick={discard} disabled={!dirty || saving}>{L('lb.discard')}</button>
          <button type="button" className="btn primary" onClick={() => void save()} disabled={!dirty || saving} aria-busy={saving || undefined}>{saving ? L('common.saving') : L('lb.save')}</button>
        </div>
      </header>
      {error === 'stale' ? (
        <div className="callout error" role="alert">{L('look.err.stale')} <div className="row gap mt"><button type="button" className="btn small" onClick={() => window.location.reload()}>{L('look.err.reload')}</button></div></div>
      ) : null}
      <div className="ds-editor" ref={editorRef}>
        <form className="ds-form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="tabs builder-tabs" role="tablist" aria-label={L('lb.title')} ref={tabsRef} onKeyDown={onTabKey}>
            {TABS.map((k) => (
              <button type="button" role="tab" key={k} id={`bt_${k}`} className={`tab${tab === k ? ' on' : ''}`} aria-selected={tab === k} aria-controls="bpanel" tabIndex={tab === k ? 0 : -1} onClick={() => pickTab(k)}>
                {L(`lb.tab.${k}` as MessageKey)}
              </button>
            ))}
          </div>
          <div id="bpanel" role="tabpanel" aria-labelledby={`bt_${tab}`}>{panel}</div>
        </form>
        <div className="ds-pv-head row between wrap gap">
          <p className="eyebrow">{L('lb.live')}</p>
          <div className="locks small" role="group" aria-label={L('lb.locksLabel')}>
            {L('lb.keeps')}
            {(['fonts', 'colours', 'style'] as const).map((k) => (
              <label key={k}><input type="checkbox" checked={locks[k]} onChange={(e) => { const v = e.target.checked; setLocks((p) => ({ ...p, [k]: v })); }} /> {L(`lb.lock.${k}` as MessageKey)}</label>
            ))}
          </div>
        </div>
        <section className="ds-stage" aria-label={L('lb.live')} ref={stageRef}>
          <div className="three-previews">
            <canvas id="pvMain" ref={mainRef} width={MAIN.w} height={MAIN.h} className="look-canvas" data-ready={drawn ? '1' : undefined} role="img" aria-label={drawn ? `${L('lb.live')}: ${pvText}` : L('lb.loading')} />
            <div className="pv-side">
              <canvas ref={aRef} width={SIDE.w} height={SIDE.h} className="look-canvas" data-ready={drawn ? '1' : undefined} aria-hidden="true" />
              <canvas ref={bRef} width={SIDE.w} height={SIDE.h} className="look-canvas" data-ready={drawn ? '1' : undefined} aria-hidden="true" />
            </div>
          </div>
          {notes.length ? <p className="muted small pv-notes">{notes.map((n) => renderNoteText(L, locale, n)).join(' ')}</p> : null}
        </section>
        <aside className="ds-preview" aria-label={L('lb.pvOptions')}>
          <div className="photo-chips" role="radiogroup" aria-label={L('lb.pvPhoto')}>
            {PHOTOS.map(([v, l]) => (
              <label key={v} className={`chip${photo === v ? ' on' : ''}`}><input type="radio" name="pvphoto" value={v} checked={photo === v} onChange={() => setPhoto(v)} />{L(l)}</label>
            ))}
          </div>
          <label htmlFor="pvText" className="small">{L('lb.pvText')}</label>
          <input id="pvText" value={pvText} maxLength={200} onChange={(e) => setPvText(e.target.value)} />
          <p className="hint mt">{L('common.asteriskHint')}</p>
          <section className="combos" aria-labelledby="cbH">
            <h2 id="cbH" className="h4">{L('lb.combos')}</h2>
            <p className="muted small">{L('lb.combosPal')}</p>
            <div className="combo-row">
              {pals.map((x) => (
                <button type="button" key={x.id} className="combo" aria-label={L('lb.usePalette', { name: paletteName(L, x.id) })} onClick={() => takePart('palette', x.id)}>
                  <LookCanvas style={{ ...miniStyle, ...x.style }} scene={photo} heading={L('sample.short')} width={108} height={135} />
                  <span className="small">{paletteName(L, x.id)}</span>
                </button>
              ))}
            </div>
            <p className="muted small mt">{L('lb.combosFonts')}</p>
            <div className="combo-row">
              {prs.map((x) => (
                <button type="button" key={x.id} className="combo" aria-label={L('lb.useFonts', { name: pairingName(L, x.id) })} onClick={() => takePart('pairing', x.id)}>
                  <LookCanvas style={{ ...miniStyle, ...x.style } as LookStyle} scene={photo} heading={L('sample.short')} width={108} height={135} />
                  <span className="small">{pairingName(L, x.id)}</span>
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>
      {toast}
    </div>
  );
}
