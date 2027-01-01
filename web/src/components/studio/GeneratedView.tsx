'use client';
/* New content, step 4 (prototype Views.content): the generated hooks, one slide per photo, captions, calls to action,
   keywords and hashtags. Everything is editable and autosaves. Slide thumbnails use the post's look and the same
   renderer as the editor and export, with each slide's own style changes. While the AI is writing, the page shows the job and reloads when done. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { editGeneratedAction, regenerateAction } from '@/app/actions/content';
import { AiJobStatus } from '@/components/AiJobStatus';
import { translator } from '@/i18n';
import { LOCALE_META, type Locale } from '@/i18n/config';
import { format as formatOf, type ResumeInfo } from '@/lib/content';
import { effectiveStyle } from '@/lib/editor';
import { jobLabels } from '@/lib/jobLabels';
import type { LookStyle } from '@/lib/looks/style';
import type { Generated, GeneratedEditInput } from '@/lib/contentViews';
import { useToast } from '../useToast';
import { AutoGrow } from './AutoGrow';
import { SlideCanvas } from './SlideCanvas';
import { FlowSteps } from './FlowSteps';
import { ReplacePhoto, photosOf, withSlidePhotos, type PhotoState } from './ReplacePhoto';
import { captionKindLabel, ctaTypeLabel, hookTypeLabel, roleLabel } from './labels';
import { saveLabelKey, useAutosave } from './useAutosave';

export type GeneratedData = {
  post: ResumeInfo;
  format: string;
  angleName: string | null;
  lang: Locale;
  generated: Generated;
  job: { id: string; failed: boolean } | null;
  look: { name: string | null; style: LookStyle };
  /** Preview (or original) URL per media id, for the slide thumbnails. */
  photos: Record<string, { url: string | null; video: boolean }>;
  videos: number;
  keywords: string;
  hashtags: string;
  mediaChanged: boolean;
  applyFailed: boolean;
};

const THUMB_W = 132;

export function GeneratedView({ locale, data }: { locale: Locale; data: GeneratedData }) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const [g, setG] = useState(data.generated);
  const [tab, setTab] = useState(() => (data.generated.captions.find((c) => c.selected) ?? data.generated.captions[0])?.id ?? '');
  const [keywords, setKeywords] = useState(data.keywords);
  const [hashtags, setHashtags] = useState(data.hashtags);
  const [job, setJob] = useState(data.job);
  const [regenBusy, setRegenBusy] = useState(false);
  const [photos, setPhotos] = useState(data.photos);
  const saver = useAutosave<GeneratedEditInput>(async (_k, e) => (await editGeneratedAction(data.post.id, e)).ok);
  const has = g.hooks.length > 0 || g.slides.length > 0;
  const f = formatOf(data.format);
  const thumbH = Math.round(THUMB_W * f.h / f.w);

  /* Selecting or editing the selected hook also changes slide 1 (the server does the same). */
  const withHookOnSlide1 = (next: Generated, text: string): Generated => {
    const s0 = next.slides[0];
    return s0 && s0.role === 'hook' ? { ...next, slides: [{ ...s0, heading: text }, ...next.slides.slice(1)] } : next;
  };
  const editHook = (id: string, text: string) => {
    setG((cur) => {
      const next = { ...cur, hooks: cur.hooks.map((h) => (h.id === id ? { ...h, text } : h)) };
      return cur.hooks.find((h) => h.id === id)?.selected ? withHookOnSlide1(next, text) : next;
    });
    if (text.trim()) saver.put(`hook:${id}`, { kind: 'hook', id, text });
  };
  const selectHook = (id: string) => {
    setG((cur) => withHookOnSlide1({ ...cur, hooks: cur.hooks.map((h) => ({ ...h, selected: h.id === id })) }, cur.hooks.find((h) => h.id === id)?.text ?? ''));
    saver.put('hookSelect', { kind: 'hookSelect', id });
  };
  const editSlide = (id: string, heading: string, body: string) => {
    setG((cur) => ({ ...cur, slides: cur.slides.map((s) => (s.id === id ? { ...s, heading, body } : s)) }));
    saver.put(`slide:${id}`, { kind: 'slide', id, heading, body });
  };
  const editCaption = (id: string, text: string) => {
    setG((cur) => ({ ...cur, captions: cur.captions.map((c) => (c.id === id ? { ...c, text } : c)) }));
    if (text.trim()) saver.put(`caption:${id}`, { kind: 'caption', id, text });
  };
  const selectCaption = (id: string) => {
    setG((cur) => ({ ...cur, captions: cur.captions.map((c) => ({ ...c, selected: c.id === id })) }));
    saver.put('captionSelect', { kind: 'captionSelect', id });
  };
  const selectCta = (id: string) => {
    setG((cur) => ({ ...cur, ctas: cur.ctas.map((c) => ({ ...c, selected: c.id === id })) }));
    saver.put('ctaSelect', { kind: 'ctaSelect', id });
  };
  const ctaToLast = async () => {
    const cta = g.ctas.find((c) => c.selected) ?? g.ctas[0];
    const last = g.slides[g.slides.length - 1];
    if (!cta || !last) return;
    await saver.flush();
    const r = await editGeneratedAction(data.post.id, { kind: 'ctaToLast' }).catch(() => null);
    if (!r?.ok) { show(L('common.notSaved'), true); return; }
    setG((cur) => ({ ...cur, slides: cur.slides.map((s) => (s.id === last.id ? { ...s, heading: cta.text } : s)) }));
    show(L('gen.lastUpdated'));
  };
  const photoChanged = (state: PhotoState) => { setG((cur) => ({ ...cur, slides: withSlidePhotos(cur.slides, state) })); setPhotos(photosOf(state.media)); };
  const tags = (k: string, h: string) => { setKeywords(k); setHashtags(h); saver.put('tags', { kind: 'tags', keywords: k, hashtags: h }); };

  const regenerate = async () => {
    if (has && !window.confirm(L('gen.regenConfirm'))) return;
    setRegenBusy(true);
    await saver.flush();
    const r = await regenerateAction(data.post.id).catch(() => null);
    setRegenBusy(false);
    if (!r?.ok) { show(L('gen.err.regen'), true); return; }
    setJob({ id: r.jobId, failed: false });
  };

  const caption = g.captions.find((c) => c.id === tab) ?? g.captions[0];
  const saveKey = saveLabelKey(saver.status);
  const otherLang = has && data.lang !== locale;

  return (
    <div className="page">
      <FlowSteps L={L} post={{ ...data.post, generated: data.post.generated || has }} current="content" />
      <header className="page-head">
        <div>
          <h1>{L('gen.h1')}</h1>
          {data.angleName ? <p className="muted">{L('gen.angle', { name: data.angleName })}</p> : null}
        </div>
        <div className="row wrap gap">
          <button type="button" className="btn ghost" onClick={() => void regenerate()} disabled={regenBusy || !!(job && !job.failed)}>{L('gen.regenAll')}</button>
          {has ? <Link className="btn primary" href={`/studio/${data.post.id}/editor`} onClick={() => void saver.flush()}>{L('gen.openEditor')}</Link> : null}
        </div>
      </header>

      {job ? (
        <section className="card" aria-live="polite">
          <p className="muted">{L('gen.loading')}</p>
          <AiJobStatus key={job.id} jobId={job.id} labels={jobLabels(L)} errorText={L('gen.err.job')}
            onRetry={() => void regenerate()} onDone={() => { setJob(null); router.refresh(); }}>
            {() => <p role="status">{L('job.done')}</p>}
          </AiJobStatus>
        </section>
      ) : null}
      {data.applyFailed ? <div className="callout error" role="alert">{L('gen.applyFailed')}</div> : null}
      {data.mediaChanged && has ? (
        <div className="callout warn"><span>{L('gen.mediaChanged')}</span> <button type="button" className="btn small" onClick={() => void regenerate()}>{L('gen.regenSlides')}</button></div>
      ) : null}
      {otherLang ? <div className="callout info">{L('gen.otherLang', { lang: LOCALE_META[data.lang].name })}</div> : null}
      {!has && !job ? (
        <div className="empty">
          <p className="muted">{L('gen.none')}</p>
          <Link className="btn primary" href={`/studio/${data.post.id}/angles`}>{L('gen.chooseAngle')}</Link>
        </div>
      ) : null}

      {has ? (
        <div className="gen">
          <section className="card" aria-labelledby="hooksH">
            <h2 id="hooksH" className="h3">{L('gen.hooks')} <span className="muted small">· {L('gen.hooksHint')}</span></h2>
            <ol className="hook-list">
              {g.hooks.map((h, i) => (
                <li key={h.id} className={`hook${h.selected ? ' on' : ''}`}>
                  <input type="radio" name="hook" checked={h.selected} onChange={() => selectHook(h.id)} aria-label={L('gen.useHook', { i: i + 1 })} />
                  <div className="hook-body">
                    <AutoGrow oneLine value={h.text} maxLength={300} aria-label={L('gen.hookText', { i: i + 1 })} onValue={(v) => editHook(h.id, v)} />
                    <span className="muted small"><span className="tag">{hookTypeLabel(L, h.type)}</span> {h.why}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="card" aria-labelledby="slidesH">
            <h2 id="slidesH" className="h3">{L('gen.slides')} <span className="muted small">· {L('gen.slidesHint', { n: g.slides.length })}</span></h2>
            <p className="muted small">{L('common.asteriskHint')}{data.look.name ? ` · ${L('gen.lookUsed', { name: data.look.name })}` : ''}</p>
            <ol className="slide-list">
              {g.slides.map((s, i) => {
                const photo = s.mediaId ? photos[s.mediaId] : undefined;
                return (
                  <li key={s.id} className="slide-row">
                    <SlideThumb src={photo?.url ?? null} style={effectiveStyle(data.look.style, s.style)} heading={s.heading} body={s.body} w={THUMB_W} h={thumbH} />
                    <div className="slide-fields">
                      <span className="small"><strong>{L('common.slideN', { i: i + 1 })}</strong> · <span className="muted">{roleLabel(L, s.role)}</span></span>
                      <AutoGrow value={s.heading} maxLength={600} aria-label={L('gen.slideHeading', { i: i + 1 })} onValue={(v) => editSlide(s.id, v, s.body)} />
                      <AutoGrow value={s.body} maxLength={1200} placeholder={L('gen.bodyPh')} aria-label={L('gen.slideBody', { i: i + 1 })} onValue={(v) => editSlide(s.id, s.heading, v)} />
                      <div className="slide-actions">
                        <ReplacePhoto L={L} postId={data.post.id} slideId={s.id} n={i + 1} currentMediaId={s.mediaId} photos={photos} onReplaced={photoChanged} onMessage={show} className="btn small ghost" />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            {data.videos ? <p className="hint">{L('gen.videosLater')}</p> : null}
          </section>

          <section className="card" aria-labelledby="capH">
            <h2 id="capH" className="h3">{L('gen.caption')}</h2>
            <div className="tabs" role="tablist" aria-labelledby="capH">
              {g.captions.map((c) => (
                <button key={c.id} type="button" role="tab" id={`tab-${c.id}`} aria-selected={c.id === caption?.id} aria-controls="cap-panel"
                  className={`tab${c.id === caption?.id ? ' on' : ''}`} onClick={() => setTab(c.id)}>
                  {captionKindLabel(L, c.kind)}{c.selected ? ' ✓' : ''}
                </button>
              ))}
            </div>
            {caption ? (
              <div id="cap-panel" role="tabpanel" aria-labelledby={`tab-${caption.id}`}>
                <AutoGrow value={caption.text} maxLength={2200} aria-label={L('gen.captionNamed', { kind: captionKindLabel(L, caption.kind) })} onValue={(v) => editCaption(caption.id, v)} />
                <label className="check mt-s">
                  <input type="radio" name="caption" checked={caption.selected} onChange={() => selectCaption(caption.id)} />
                  <span>{L('gen.useCaption')}</span>
                </label>
                <p className="muted small">{L('gen.captionHint')}</p>
              </div>
            ) : null}
          </section>

          <section className="card" aria-labelledby="ctaH">
            <h2 id="ctaH" className="h3">{L('gen.cta')}</h2>
            <div className="cta-list" role="radiogroup" aria-labelledby="ctaH">
              {g.ctas.map((c) => (
                <label key={c.id} className={`cta-opt${c.selected ? ' on' : ''}`}>
                  <input type="radio" name="cta" checked={c.selected} onChange={() => selectCta(c.id)} />
                  <span><span className="tag">{ctaTypeLabel(L, c.type)}</span> {c.text}</span>
                </label>
              ))}
            </div>
            <button type="button" className="btn small mt" onClick={() => void ctaToLast()} disabled={!g.ctas.length || g.slides.length < 2}>{L('gen.ctaToLast')}</button>
          </section>

          <section className="card" aria-labelledby="kwH">
            <h2 id="kwH" className="h3">{L('gen.kwTitle')}</h2>
            <div className="field">
              <label htmlFor="kw">{L('gen.keywords')}</label>
              <input id="kw" value={keywords} maxLength={1000} onChange={(e) => tags(e.currentTarget.value, hashtags)} />
            </div>
            <div className="field">
              <label htmlFor="ht">{L('gen.hashtags')} <span className="muted small">· {L('gen.hashtagsHint')}</span></label>
              <input id="ht" value={hashtags} maxLength={1000} autoCapitalize="none" spellCheck={false} onChange={(e) => tags(keywords, e.currentTarget.value)} />
            </div>
          </section>
        </div>
      ) : null}
      <p className={`muted small${saver.status === 'error' ? ' field-error' : ''}`} role="status" aria-live="polite">{has ? (saveKey ? L(saveKey) : L('common.savedAuto')) : ''}</p>
      {toast}
    </div>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  const key = JSON.stringify(value);
  useEffect(() => { const t = setTimeout(() => setV(JSON.parse(key) as T), ms); return () => clearTimeout(t); }, [key, ms]);
  return v;
}

/** A slide thumbnail; redrawn after a short pause while typing, not on every key. */
function SlideThumb({ src, style, heading, body, w, h }: { src: string | null; style: LookStyle & { offsetY?: number }; heading: string; body: string; w: number; h: number }) {
  const shown = useDebounced({ heading, body }, 400);
  return <div className="slide-thumb"><SlideCanvas src={src} style={style} heading={shown.heading} body={shown.body} width={w} height={h} /></div>;
}
