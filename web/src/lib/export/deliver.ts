/* Getting exported files to the person (browser-only): the remembered file type, a download, and the system share
   sheet for ONE file (on a phone: "Save Image" puts it in Photos). Call only from event handlers. */
import { JPEG_QUALITY, type ImageKind } from './names';

export type ExportPrefs = { kind: ImageKind; quality: number };
const KEY = 'creatorBrain.exportPrefs';
export const DEFAULT_PREFS: ExportPrefs = { kind: 'jpeg', quality: JPEG_QUALITY.initial };

/** Parses stored settings; anything unexpected gives the defaults. Pure (tested). */
export function parsePrefs(raw: string | null): ExportPrefs {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<ExportPrefs> | null;
    const kind: ImageKind = v?.kind === 'png' ? 'png' : 'jpeg';
    const q = Number(v?.quality);
    const quality = Number.isFinite(q) ? Math.min(JPEG_QUALITY.max, Math.max(JPEG_QUALITY.min, Math.round(q))) : JPEG_QUALITY.initial;
    return { kind, quality };
  } catch { return DEFAULT_PREFS; }
}

/** The file type and quality chosen last on the export screen (used by every single-slide Save). */
export function readPrefs(): ExportPrefs {
  try { return parsePrefs(window.localStorage.getItem(KEY)); } catch { return DEFAULT_PREFS; }
}
export function writePrefs(p: ExportPrefs): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(parsePrefs(JSON.stringify(p)))); } catch { /* private mode: not remembered */ }
}

/** Starts a download of a blob (an object URL, released a minute later). */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** True where the browser can hand these files to the system share sheet (phones). */
export function canShareFiles(files: File[]): boolean {
  try { return typeof navigator.share === 'function' && !!navigator.canShare?.({ files }); } catch { return false; }
}

export type Delivery = 'shared' | 'downloaded' | 'cancelled' | 'needsTap';

/**
 * One file: the share sheet where the browser can share files, else a download. 'needsTap' when the browser no longer
 * counts the tap (rendering took a moment): the file is ready and one more tap shares it. A share that fails for any
 * other reason falls back to a download.
 */
export async function deliverFile(file: File): Promise<Delivery> {
  if (!canShareFiles([file])) { downloadBlob(file, file.name); return 'downloaded'; }
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (e) {
    const name = e instanceof DOMException || e instanceof Error ? e.name : '';
    if (name === 'AbortError') return 'cancelled';
    if (name === 'NotAllowedError') return 'needsTap';
    downloadBlob(file, file.name);
    return 'downloaded';
  }
}
