'use client';
/* New content, step 1 (prototype Views.new): choose a format and add photos (and videos, kept for later).
   Files go straight from the phone to the private Storage bucket: the server hands out signed upload URLs for paths
   it chose, the browser PUTs each file with progress, then the server checks and records it. For every photo the
   browser also makes a small JPEG preview with the EXIF orientation applied (the AI and the thumbnails use it); the
   original is uploaded exactly as it is. The post itself is created with the first upload, and the address changes
   to /studio/<id>/media without reloading, so uploads keep running. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  confirmUploadAction, createContentAction, patchContentAction, prepareUploadsAction, removeMediaAction, reorderMediaAction,
} from '@/app/actions/content';
import { formatNumber, translator, type MessageKey } from '@/i18n';
import type { Locale } from '@/i18n/config';
import {
  FORMATS, MAX_MEDIA, PREVIEW_MAX_BYTES, PREVIEW_MAX_SIDE, checkFiles, isImageType, type FileProblem, type FormatId, type MediaType, type ResumeInfo,
} from '@/lib/content';
import { SCENES, sceneImage } from '@/lib/render';
import type { MediaItem } from '@/lib/contentViews';
import { useToast } from '../useToast';
import { FlowSteps } from './FlowSteps';
import { formatDesc, formatLabel } from './labels';

type Item = {
  key: string; mediaId: string | null; name: string; kind: 'image' | 'video'; thumb: string | null;
  status: 'uploading' | 'done' | 'error'; progress: number; error?: string;
};

const fromMedia = (m: MediaItem): Item => ({ key: m.id, mediaId: m.id, name: m.name, kind: m.kind, thumb: m.previewUrl, status: 'done', progress: 1 });

/** A JPEG preview (orientation applied, long side at most PREVIEW_MAX_SIDE) and the photo's displayed size. */
async function makePreview(file: Blob): Promise<{ blob: Blob; width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = bmp;
    const k = Math.min(1, PREVIEW_MAX_SIDE / Math.max(width, height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width * k)); c.height = Math.max(1, Math.round(height * k));
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    for (const q of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size <= PREVIEW_MAX_BYTES) return { blob, width, height };
    }
    return null;
  } catch { return null; }
}

/** PUTs a file to a signed upload URL with progress (fetch cannot report upload progress). */
function putFile(url: string, body: Blob, type: string, apiKey: string, onProgress?: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('content-type', type);
    x.setRequestHeader('x-upsert', 'false');
    x.setRequestHeader('cache-control', 'max-age=3600');
    x.setRequestHeader('apikey', apiKey);
    if (onProgress) x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(String(x.status))));
    x.onerror = () => reject(new Error('network'));
    x.send(body);
  });
}

export function MediaStep({ locale, projectId, post, initialFormat, initialMedia }: {
  locale: Locale; projectId: string; post: ResumeInfo | null; initialFormat: FormatId; initialMedia: MediaItem[];
}) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const [contentId, setContentId] = useState<string | null>(post?.id ?? null);
  const [format, setFormat] = useState<FormatId>(initialFormat);
  const [items, setItems] = useState<Item[]>(() => initialMedia.map(fromMedia));
  const [problems, setProblems] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [sampling, setSampling] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const creating = useRef<Promise<string | null> | null>(null);
  const blobs = useRef<string[]>([]);
  useEffect(() => () => { blobs.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const uploading = items.some((i) => i.status === 'uploading');
  const done = items.filter((i) => i.status === 'done');
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  /* The post is created with the first file; the address becomes /studio/<id>/media without a reload. */
  const ensureContent = async (): Promise<string | null> => {
    if (contentId) return contentId;
    if (!creating.current) {
      creating.current = createContentAction(projectId, format).then((r) => {
        if (!r.ok) { creating.current = null; return null; }
        setContentId(r.id);
        window.history.replaceState(null, '', `/studio/${r.id}/media`);
        return r.id;
      }).catch(() => { creating.current = null; return null; });
    }
    return creating.current;
  };

  const problemText = (p: FileProblem) => {
    if (p.problem === 'size') return L('new.err.size', { name: p.name, mb: formatNumber(locale, p.mb ?? 0) });
    return L(({ type: 'new.err.type', max: 'new.err.max', empty: 'new.err.empty' } as Record<string, MessageKey>)[p.problem]!, { name: p.name });
  };

  const add = async (files: File[]) => {
    const { ok, problems: bad } = checkFiles(files, items.filter((i) => i.status !== 'error').length);
    setProblems(bad.map(problemText));
    if (!ok.length) return;
    const id = await ensureContent();
    if (!id) { show(L('new.err.create'), true); return; }
    const previews = await Promise.all(ok.map((f) => (isImageType(f.mediaType) ? makePreview(f) : Promise.resolve(null))));
    const pending: Item[] = ok.map((f, i) => {
      const local = previews[i] ? URL.createObjectURL(previews[i]!.blob) : null;
      if (local) blobs.current.push(local);
      return { key: `local-${Date.now()}-${i}-${f.name}`, mediaId: null, name: f.name, kind: isImageType(f.mediaType) ? 'image' : 'video', thumb: local, status: 'uploading', progress: 0 };
    });
    setItems((xs) => [...xs, ...pending]);
    const specs = ok.map((f, i) => ({ name: f.name.slice(0, 255), type: f.mediaType as MediaType, size: f.size, width: previews[i]?.width ?? null, height: previews[i]?.height ?? null, preview: !!previews[i] }));
    const r = await prepareUploadsAction(id, specs).catch(() => null);
    if (!r?.ok) {
      const msg = L(r && !r.ok && r.error === 'limit' ? 'new.err.limit' : 'new.err.upload', { name: '', max: MAX_MEDIA }).trim();
      pending.forEach((p) => patch(p.key, { status: 'error', error: msg }));
      return;
    }
    const { tickets, apiKey } = r;
    let next = 0;
    const worker = async () => {
      while (next < ok.length) {
        const i = next++;
        const f = ok[i]!, t = tickets[i]!, p = pending[i]!, spec = specs[i]!;
        try {
          await putFile(t.original, f, spec.type, apiKey, (x) => patch(p.key, { progress: x * 0.95 }));
          if (t.preview && previews[i]) await putFile(t.preview, previews[i]!.blob, 'image/jpeg', apiKey);
          const c = await confirmUploadAction(id, { ...spec, mediaId: t.mediaId });
          if (!c.ok) throw new Error(c.error);
          patch(p.key, { mediaId: c.media.id, status: 'done', progress: 1, thumb: p.thumb ?? c.media.previewUrl });
        } catch {
          patch(p.key, { status: 'error', error: L('new.err.upload', { name: f.name }) });
        }
      }
    };
    await Promise.all([worker(), worker()]); // two at a time: kind to phone connections
  };

  const addSamples = async () => {
    setSampling(true);
    try {
      const files: File[] = [];
      for (const [i, kind] of SCENES.entries()) {
        const blob = await new Promise<Blob | null>((r) => sceneImage(kind).toBlob(r, 'image/jpeg', 0.9));
        if (blob) files.push(new File([blob], `0${i + 1}-${L(`sample.file.${kind}` as MessageKey)}.jpg`, { type: 'image/jpeg' }));
      }
      await add(files);
    } finally { setSampling(false); }
  };

  const saveOrder = async (next: Item[]) => {
    const prev = items;
    setItems(next);
    const ids = next.filter((i) => i.status === 'done' && i.mediaId).map((i) => i.mediaId!);
    if (!contentId || ids.length < 2) return;
    const r = await reorderMediaAction(contentId, ids).catch(() => null);
    if (!r?.ok) { setItems(prev); show(L('new.err.order'), true); }
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m!);
    void saveOrder(next);
  };
  const remove = async (it: Item) => {
    if (it.status === 'done' && it.mediaId && contentId) {
      patch(it.key, { status: 'uploading', progress: 1 });
      const r = await removeMediaAction(contentId, it.mediaId).catch(() => null);
      if (!r?.ok) { patch(it.key, { status: 'done' }); show(L('new.err.remove'), true); return; }
    }
    setItems((xs) => xs.filter((x) => x.key !== it.key));
  };

  const chooseFormat = (f: FormatId) => {
    setFormat(f);
    if (contentId) void patchContentAction(contentId, { format: f }).then((r) => { if (!r.ok) show(L('common.notSaved'), true); });
  };

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault(); setOver(false);
    if (e.dataTransfer.files.length) void add(Array.from(e.dataTransfer.files));
  };
  const steps = contentId ? { id: contentId, hasStory: post?.hasStory ?? false, hasAngle: post?.hasAngle ?? false, generated: post?.generated ?? false, mediaCount: done.length } : null;

  return (
    <div className="page">
      {steps ? <FlowSteps L={L} post={steps} current="media" /> : null}
      <header className="page-head"><div><h1>{L(post ? 'new.h1Existing' : 'common.createContent')}</h1><p className="muted">{L('new.lede')}</p></div></header>
      <section aria-labelledby="fmtH">
        <h2 id="fmtH" className="h3">{L('new.format')}</h2>
        <div className="format-grid" role="radiogroup" aria-labelledby="fmtH">
          {FORMATS.map((f) => (
            <label key={f.id} className={`format${format === f.id ? ' on' : ''}`}>
              <input type="radio" name="fmt" value={f.id} checked={format === f.id} onChange={() => chooseFormat(f.id)} />
              <span className={`fmt-shape${f.h > 1500 ? ' tall' : ''}`} aria-hidden="true" />
              <strong>{formatLabel(L, f.id)}</strong>
              <span className="muted small">{formatDesc(L, f.id)}</span>
              {f.video ? <span className="tag">{L('new.phase3')}</span> : null}
            </label>
          ))}
        </div>
      </section>
      <section aria-labelledby="medH" className="mt-l">
        <div className="row between wrap gap">
          <h2 id="medH" className="h3">{L('new.media')}</h2>
          <button type="button" className="btn small ghost" onClick={() => void addSamples()} disabled={sampling || uploading || items.length >= MAX_MEDIA}>{L('new.sample')}</button>
        </div>
        <label className={`dropzone${over ? ' over' : ''}`} htmlFor="file"
          onDragEnter={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
          onDragLeave={() => setOver(false)} onDrop={onDrop}>
          {/* image/* lets phones offer the camera roll (iPhones convert HEIC photos to JPEG); no `capture`, so nothing forces the camera. */}
          <input type="file" id="file" accept="image/*,video/mp4,video/quicktime" multiple className="sr-only"
            onChange={(e) => { const fs = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void add(fs); }} />
          <span className="dz-ico" aria-hidden="true" />
          <strong>{L('new.drop')}</strong>
          <span className="muted small">{L('new.dropHint')}</span>
        </label>
        {problems.length ? (
          <div className="callout error mt" role="alert">
            <strong>{L('new.notAdded')}</strong>
            <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            <button type="button" className="btn small ghost" onClick={() => setProblems([])}>{L('common.dismiss')}</button>
          </div>
        ) : null}
        {items.length ? (
          <>
            <p className="muted small mt">{L('new.items', { n: items.length })} · {L('new.reorder')}</p>
            <ol className="media-list">
              {items.map((m, i) => (
                <li key={m.key} className={`media-item${m.status === 'error' ? ' failed' : ''}`} draggable={m.status === 'done'}
                  onDragStart={(e) => { dragFrom.current = i; e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('dragging'); }}
                  onDragEnd={(e) => { e.currentTarget.classList.remove('dragging'); dragFrom.current = null; }}
                  onDragOver={(e) => { if (dragFrom.current !== null) e.preventDefault(); }}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (dragFrom.current !== null) move(dragFrom.current, i); dragFrom.current = null; }}>
                  {m.kind === 'video' ? <div className="vid-thumb">{L('new.videoLater')}</div>
                    /* A plain img: thumbnails are local blob URLs or short-lived signed URLs of private files, not for an image optimiser. */
                    // eslint-disable-next-line @next/next/no-img-element
                    : m.thumb ? <img className="media-thumb" src={m.thumb} alt="" draggable={false} /> : <span className="media-thumb" aria-hidden="true" />}
                  <span className="small ellipsis" title={m.name}>{i + 1}. {m.name}</span>
                  {m.status === 'uploading' ? <progress max={1} value={m.progress} aria-label={L('new.uploading', { name: m.name })} /> : null}
                  {m.status === 'error' ? <span className="field-error small" role="alert">{m.error}</span> : null}
                  <span className="row gap-s">
                    <button type="button" className="icon-btn" onClick={() => move(i, i - 1)} disabled={i === 0 || m.status !== 'done' || items[i - 1]?.status !== 'done'} aria-label={L('new.earlier', { name: m.name })}>←</button>
                    <button type="button" className="icon-btn" onClick={() => move(i, i + 1)} disabled={i === items.length - 1 || m.status !== 'done' || items[i + 1]?.status !== 'done'} aria-label={L('new.later', { name: m.name })}>→</button>
                    <button type="button" className="icon-btn" onClick={() => void remove(m)} disabled={m.status === 'uploading'} aria-label={L('new.remove', { name: m.name })}>✕</button>
                  </span>
                </li>
              ))}
            </ol>
            {post?.generated ? <p className="hint">{L('new.changedAfter')}</p> : null}
          </>
        ) : null}
      </section>
      <div className="row end gap form-actions">
        <Link className="btn ghost" href="/studio">{L('common.cancel')}</Link>
        <button type="button" className="btn primary" disabled={!done.length || uploading || !contentId} aria-busy={uploading || undefined}
          onClick={() => contentId && router.push(`/studio/${contentId}/story`)}>{uploading ? L('new.uploadingShort') : L('new.toStory')}</button>
      </div>
      {toast}
    </div>
  );
}
