'use client';
/* Carousel preview (prototype previewView, prd.md 6.1): a phone mock-up at the format's aspect ratio showing the post
   like a feed post (creator, slide, dots, caption, call to action, hashtags). Swipe, the arrow buttons, ← → keys or
   the all-slides row move between slides. Drawn by the same renderer as the editor and the export. */
import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { useToast } from '../useToast';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { format as formatOf } from '@/lib/content';
import { effectiveStyle } from '@/lib/editor';
import { FlowSteps } from './FlowSteps';
import { ReplacePhoto, photosOf, withSlidePhotos, type PhotoState } from './ReplacePhoto';
import { SaveSlideButton } from './SaveSlideButton';
import { SlideCanvas } from './SlideCanvas';
import { roleLabel, titleOf } from './labels';
import type { SlidesData } from './slidesData';
import { useArrowKeys, useSlideParam, useSwipe } from './useSlideNav';

const MAIN_W = 400, THUMB_W = 120;

export function PreviewView({ locale, data, start }: { locale: Locale; data: SlidesData; start: number }) {
  const L = useMemo(() => translator(locale), [locale]);
  const [toast, show] = useToast();
  const [slides, setSlides] = useState(data.slides);
  const [photos, setPhotos] = useState(data.photos);
  const n = slides.length;
  const [i, setI] = useState(Math.min(start, n - 1));
  const go = useCallback((dir: 1 | -1) => setI((x) => Math.min(n - 1, Math.max(0, x + dir))), [n]);
  useArrowKeys(go);
  useSlideParam(i);
  const swipe = useSwipe(go);
  const f = formatOf(data.format);
  const h = (w: number) => Math.round(w * f.h / f.w);
  const s = slides[i] ?? slides[0]!;
  const ph = (mediaId: string | null) => (mediaId ? photos[mediaId] : undefined);
  const style = (o: (typeof slides)[number]) => effectiveStyle(data.look.style, o.style);
  const who = data.creatorName || titleOf(L, data.title);
  const photoChanged = (state: PhotoState) => { setSlides((xs) => withSlidePhotos(xs, state)); setPhotos(photosOf(state.media)); };
  const exportable = slides.filter((x) => !(x.mediaId && photos[x.mediaId]?.video));
  const exportIndex = exportable.findIndex((x) => x.id === s.id);
  const cta = data.cta && !data.caption.toLowerCase().includes(data.cta.toLowerCase()) ? data.cta : '';

  return (
    <div className="page">
      <FlowSteps L={L} post={data.post} current="preview" />
      <header className="page-head">
        <div><h1>{L('pv.title')}</h1><p className="muted">{L('pv.lede')}</p></div>
        <div className="row gap wrap">
          <Link className="btn ghost" href={`/studio/${data.post.id}/editor?slide=${i + 1}`}>{L('pv.editSlide')}</Link>
          <Link className="btn primary" href={`/studio/${data.post.id}/export`}>{L('step.export')}</Link>
        </div>
      </header>
      <div className="preview-layout">
        <div className="pv-main">
          <div className="phone" role="region" aria-roledescription={L('pv.carousel')} aria-label={titleOf(L, data.title)}>
            <div className="ph-head"><span className="avatar" aria-hidden="true">{(who[0] ?? '?').toUpperCase()}</span><strong>{who}</strong></div>
            <div className="ph-media" {...swipe}>
              <SlideCanvas src={ph(s.mediaId)?.url ?? null} style={style(s)} heading={s.heading} body={s.body} width={MAIN_W} height={h(MAIN_W)}
                placeholder={ph(s.mediaId)?.video ? L('new.video') : undefined} />
              <button type="button" className="ph-nav prev" onClick={() => go(-1)} disabled={i === 0} aria-label={L('pv.prev')}>‹</button>
              <button type="button" className="ph-nav next" onClick={() => go(1)} disabled={i === n - 1} aria-label={L('pv.next')}>›</button>
              <span className="ph-count" aria-live="polite"><span className="sr-only">{L('pv.count', { i: i + 1, n })}</span><span aria-hidden="true">{i + 1}/{n}</span></span>
            </div>
            <div className="dots" aria-hidden="true">{slides.map((x, j) => <span key={x.id} className={j === i ? 'on' : undefined} />)}</div>
            <div className="ph-cap">
              {data.caption ? <p className="ph-text"><strong>{who}</strong> {data.caption}</p> : <p className="muted">{L('pv.noCaption')}</p>}
              {cta ? <p className="ph-text">{cta}</p> : null}
              {data.hashtags ? <p className="tagline">{data.hashtags}</p> : null}
            </div>
          </div>
          <div className="row gap wrap pv-actions">
            {exportIndex >= 0 ? <SaveSlideButton L={L} postId={data.post.id} title={data.title} format={data.format} look={data.look.style} slide={s} index={exportIndex} onMessage={show} /> : null}
            <ReplacePhoto L={L} postId={data.post.id} slideId={s.id} n={i + 1} currentMediaId={s.mediaId} photos={photos} onReplaced={photoChanged} onMessage={show} className="btn small ghost" />
          </div>
        </div>
        <section className="all-slides" aria-labelledby="pvAll">
          <h2 id="pvAll" className="h4">{L('pv.all')}</h2>
          <div className="pv-strip">
            {slides.map((x, j) => (
              <button type="button" key={x.id} className={`slide-btn${j === i ? ' on' : ''}`} aria-current={j === i ? 'true' : undefined}
                aria-label={`${L('pv.show', { i: j + 1 })}: ${roleLabel(L, x.role)}`} onClick={() => setI(j)}>
                <SlideCanvas src={ph(x.mediaId)?.url ?? null} style={style(x)} heading={x.heading} body={x.body} width={THUMB_W} height={h(THUMB_W)}
                  placeholder={ph(x.mediaId)?.video ? L('new.video') : undefined} />
              </button>
            ))}
          </div>
        </section>
      </div>
      {toast}
    </div>
  );
}
