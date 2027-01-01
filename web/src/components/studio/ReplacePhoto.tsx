'use client';
/* "Replace photo" for one slide (editor, generated content, preview): a dialog with the post's other photos (picking
   one swaps the photos of the two slides) and "Upload a new photo" (the same checked, signed upload as the media
   step; it replaces this slide's photo). The slide keeps its text, role and style. After a change the screen gets
   the post's photo state back and redraws. Also exports the upload used by "Replace" in the photo list. */
import { useRef, useState } from 'react';
import { confirmReplaceAction, prepareReplaceAction, setSlidePhotoAction, type PhotoState } from '@/app/actions/content';
import type { Translator } from '@/i18n';
import { MAX_MEDIA, checkFiles, isImageType, type FileProblem } from '@/lib/content';
import type { MediaItem } from '@/lib/contentViews';
import { makePreview, putFile } from './upload';

export type Photos = Record<string, { url: string | null; video: boolean }>;
export type { PhotoState };

/** The photo map the screens draw from, in the post's order. */
export const photosOf = (media: MediaItem[]): Photos =>
  Object.fromEntries(media.map((m) => [m.id, { url: m.previewUrl ?? m.url, video: m.kind === 'video' }]));

/** Applies a photo state to a screen's slides (only the photo link changes). */
export function withSlidePhotos<S extends { id: string; mediaId: string | null }>(slides: S[], state: PhotoState): S[] {
  const by = new Map(state.slides.map((s) => [s.id, s.mediaId]));
  return slides.map((s) => (by.has(s.id) ? { ...s, mediaId: by.get(s.id) ?? null } : s));
}

export type ReplaceTarget = { kind: 'media'; mediaId: string } | { kind: 'slide'; slideId: string };
export class UploadProblem extends Error { constructor(public readonly text: string) { super('upload'); } }

/** Uploads a photo that replaces a photo of the post or one slide's photo. Throws UploadProblem with a message. */
export async function uploadReplacement(L: Translator, postId: string, target: ReplaceTarget, file: File, onProgress?: (p: number) => void): Promise<PhotoState> {
  const { ok, problems } = checkFiles([file], 0);
  const f = ok[0];
  if (!f || !isImageType(f.mediaType)) throw new UploadProblem(fileProblemText(L, problems[0] ?? { name: file.name, problem: 'type' }));
  const preview = await makePreview(f);
  const spec = { name: f.name.slice(0, 255) || 'photo', type: f.mediaType, size: f.size, width: preview?.width ?? null, height: preview?.height ?? null, preview: !!preview };
  const r = await prepareReplaceAction(postId, target, spec).catch(() => null);
  if (!r?.ok) throw new UploadProblem(r && r.error === 'limit' ? L('new.err.limit', { max: MAX_MEDIA }) : L('rp.err.upload'));
  try {
    await putFile(r.ticket.original, f, spec.type, r.apiKey, (x) => onProgress?.(x * 0.95));
    if (r.ticket.preview && preview) await putFile(r.ticket.preview, preview.blob, 'image/jpeg', r.apiKey);
  } catch { throw new UploadProblem(L('rp.err.upload')); }
  const c = await confirmReplaceAction(postId, target, { ...spec, mediaId: r.ticket.mediaId }).catch(() => null);
  if (!c?.ok) throw new UploadProblem(c && c.error === 'limit' ? L('new.err.limit', { max: MAX_MEDIA }) : L('rp.err.upload'));
  onProgress?.(1);
  return c.state;
}

export function fileProblemText(L: Translator, p: FileProblem): string {
  if (p.problem === 'size') return L('new.err.size', { name: p.name, mb: String(p.mb ?? 0) });
  return L(p.problem === 'empty' ? 'new.err.empty' : 'new.err.type', { name: p.name });
}

export function ReplacePhoto({ L, postId, slideId, n, currentMediaId, photos, onReplaced, onMessage, className = 'btn small' }: {
  L: Translator; postId: string; slideId: string;
  /** 1-based slide number. */
  n: number;
  currentMediaId: string | null; photos: Photos;
  onReplaced: (state: PhotoState) => void; onMessage: (msg: string, error?: boolean) => void; className?: string;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const titleId = `rp-t-${slideId}`, fileId = `rp-f-${slideId}`;
  const choices = Object.entries(photos).filter(([, p]) => !p.video);

  const open = () => { setError(''); setProgress(null); dlg.current?.showModal(); };
  const close = () => { if (!busy) dlg.current?.close(); };
  const done = (state: PhotoState, msg: string) => { onReplaced(state); onMessage(msg); dlg.current?.close(); };

  const pick = async (mediaId: string) => {
    if (busy || mediaId === currentMediaId) return;
    setBusy(true); setError('');
    const r = await setSlidePhotoAction(postId, slideId, mediaId).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setError(L('rp.err.pick')); return; }
    done(r.state, L('rp.replaced', { i: n }));
  };
  const upload = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true); setError(''); setProgress(0);
    try {
      const state = await uploadReplacement(L, postId, { kind: 'slide', slideId }, file, setProgress);
      setBusy(false);
      done(state, L('rp.replaced', { i: n }));
    } catch (e) {
      setBusy(false); setProgress(null);
      setError(e instanceof UploadProblem ? e.text : L('rp.err.upload'));
    }
  };

  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={open} aria-label={L('rp.openN', { i: n })}>{L('rp.open')}</button>
      <dialog ref={dlg} className="modal rp-dialog" aria-labelledby={titleId} onClick={(e) => { if (e.target === dlg.current) close(); }}
        onCancel={(e) => { if (busy) e.preventDefault(); }}>
        <div className="dlg">
          <div className="row between gap"><h2 id={titleId} className="h3">{L('rp.title', { i: n })}</h2><button type="button" className="btn ghost small" onClick={close} disabled={busy}>{L('common.close')}</button></div>
          <p className="muted small">{L('rp.keeps')}</p>
          {choices.length > 1 ? (
            <section aria-labelledby={`${titleId}-pick`}>
              <h3 id={`${titleId}-pick`} className="h4">{L('rp.pick')}</h3>
              <ul className="rp-grid">
                {choices.map(([id, p], j) => {
                  const on = id === currentMediaId;
                  return (
                    <li key={id}>
                      <button type="button" className={`rp-photo${on ? ' on' : ''}`} onClick={() => void pick(id)} disabled={busy || on} aria-pressed={on}
                        aria-label={on ? L('rp.currentN', { i: j + 1 }) : L('rp.useN', { i: j + 1 })}>
                        {/* A plain img: short-lived signed URLs of private files, not for an image optimiser. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.url ? <img src={p.url} alt="" /> : <span className="rp-empty" aria-hidden="true" />}
                        <span className="small">{j + 1}{on ? ` · ${L('rp.current')}` : ''}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="hint">{L('rp.swapHint')}</p>
            </section>
          ) : null}
          <section className="mt">
            <h3 className="h4">{L('rp.new')}</h3>
            <label className="btn" htmlFor={fileId} aria-disabled={busy || undefined}>{L('rp.upload')}</label>
            {/* image/* lets phones offer the camera roll; no `capture`. */}
            <input type="file" id={fileId} accept="image/*" className="sr-only" disabled={busy}
              onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void upload(f); }} />
            {progress !== null ? <progress className="rp-progress" max={1} value={progress} aria-label={L('rp.uploading')} /> : null}
          </section>
          {error ? <div className="callout error mt" role="alert">{error}</div> : null}
          <p className="sr-only" role="status" aria-live="polite">{busy ? L('rp.working') : ''}</p>
        </div>
      </dialog>
    </>
  );
}
