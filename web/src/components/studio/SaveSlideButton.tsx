'use client';
/* "Save" for one slide (editor, preview, export): renders that slide at full size from the original photo with the
   shared renderer, in the file type chosen on the export screen (JPEG 92 % until then), then opens the share sheet
   with that one file where the browser can (phones: Save Image -> Photos), or downloads it. If the browser no longer
   counts the tap by the time the file is ready, the button says so and the next tap shares the ready file. A save
   marks the post exported, like the export screen. */
import { useRef, useState } from 'react';
import { recordExportAction } from '@/app/actions/content';
import type { Translator } from '@/i18n';
import type { FormatId } from '@/lib/content';
import { deliverFile, readPrefs, type ExportPrefs } from '@/lib/export/deliver';
import { exportNames } from '@/lib/export/names';
import type { LookStyle } from '@/lib/looks/style';
import { SlideProblem, originalUrls, problemText, renderSlideFile, type ExportSlide } from './slideFile';

export function SaveSlideButton({ L, postId, title, format, look, slide, index, prefs, disabled, className = 'btn small', onMessage, onSaved }: {
  L: Translator; postId: string; title: string; format: FormatId; look: LookStyle; slide: ExportSlide;
  /** 0-based number of the slide among the exported slides (file name and messages). */
  index: number;
  /** The export screen passes its current choice; elsewhere the remembered one is used. */
  prefs?: ExportPrefs;
  disabled?: boolean; className?: string;
  onMessage: (msg: string, error?: boolean) => void;
  onSaved?: (exportedAt: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const ready = useRef<{ key: string; file: File } | null>(null);
  const [readyKey, setReadyKey] = useState<string | null>(null);

  const save = async () => {
    if (busy) return;
    const p = prefs ?? readPrefs();
    const key = JSON.stringify([slide, look, p, index, title]);
    setBusy(true);
    try {
      let file = ready.current?.key === key ? ready.current.file : null;
      if (!file) {
        const urls = await originalUrls(postId);
        const name = exportNames(title, p.kind, { slide: L('ex.fileSlide'), carousel: L('ex.fileCarousel'), caption: L('ex.fileCaption') }).slide(index);
        file = await renderSlideFile({ slide, url: urls.get(slide.id) ?? null, look, format, kind: p.kind, quality: p.quality, name, n: index + 1 });
      }
      const how = await deliverFile(file);
      if (how === 'needsTap') { ready.current = { key, file }; setReadyKey(slide.id); onMessage(L('save.tapAgain')); return; }
      ready.current = null; setReadyKey(null);
      if (how === 'cancelled') return;
      onMessage(how === 'shared' ? L('save.shared') : L('ex.downloaded', { n: 1 }));
      const r = await recordExportAction(postId).catch(() => null);
      onSaved?.(r?.ok ? r.exportedAt : null);
    } catch (e) {
      onMessage(problemText(L, e instanceof SlideProblem ? e.problem : { code: 'generic' }), true);
    } finally { setBusy(false); }
  };

  const isReady = readyKey === slide.id;
  return (
    <button type="button" className={className} onClick={() => void save()} disabled={disabled || busy} aria-busy={busy || undefined}
      aria-label={isReady ? L('save.nowN', { i: index + 1 }) : L('save.slideN', { i: index + 1 })}>
      {busy ? L('save.saving') : isReady ? L('save.now') : L('save.label')}
    </button>
  );
}
