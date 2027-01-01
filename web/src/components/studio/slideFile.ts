/* Rendering export files (browser-only): one slide at the format's full size, drawn by the shared renderer from the
   ORIGINAL photo (a fresh signed URL from exportSourcesAction), encoded as PNG or JPEG. Used by the export screen
   (all slides) and by every single-slide Save. Problems are thrown as SlideProblem with a code the screens word. */
import { exportSourcesAction } from '@/app/actions/content';
import type { Translator } from '@/i18n';
import { format as formatOf, type FormatId } from '@/lib/content';
import { effectiveStyle, type SlideOverrides } from '@/lib/editor';
import { mimeOf, qualityOf, type ImageKind } from '@/lib/export/names';
import type { LookStyle } from '@/lib/looks/style';
import { ExportFailure, corsBlocked, loadImage, renderSlideBlob } from '@/lib/render';

export type Problem = { code: 'photo' | 'tainted' | 'encode' | 'sources' | 'share' | 'generic'; slide?: number };
export class SlideProblem extends Error { constructor(public readonly problem: Problem) { super(problem.code); } }

export type ExportSlide = { id: string; heading: string; body: string; style: SlideOverrides };

/** Fresh signed URLs of the originals, by slide id. */
export async function originalUrls(postId: string): Promise<Map<string, string | null>> {
  const r = await exportSourcesAction(postId).catch(() => null);
  if (!r?.ok) throw new SlideProblem({ code: 'sources' });
  return new Map(r.sources.map((x) => [x.slideId, x.url]));
}

/** Renders one slide to a File (n: 1-based number for messages). */
export async function renderSlideFile(o: {
  slide: ExportSlide; url: string | null; look: LookStyle; format: FormatId; kind: ImageKind; quality: number; name: string; n: number;
}): Promise<File> {
  const f = formatOf(o.format);
  let img: HTMLImageElement | null = null;
  if (o.url) {
    try { img = await loadImage(o.url); } catch {
      throw new SlideProblem({ code: (await corsBlocked(o.url)) ? 'tainted' : 'photo', slide: o.n });
    }
  }
  try {
    const blob = await renderSlideBlob(img, { heading: o.slide.heading, body: o.slide.body }, effectiveStyle(o.look, o.slide.style), f.w, f.h, mimeOf(o.kind), qualityOf(o.quality));
    return new File([blob], o.name, { type: mimeOf(o.kind) });
  } catch (e) {
    throw new SlideProblem(e instanceof ExportFailure ? { code: e.code, slide: o.n } : { code: 'generic', slide: o.n });
  }
}

export function problemText(L: Translator, p: Problem): string {
  switch (p.code) {
    case 'photo': return L('ex.err.photo', { i: p.slide ?? 1 });
    case 'tainted': return L('ex.err.tainted');
    case 'encode': return L('ex.err.encode');
    case 'sources': return L('ex.err.sources');
    case 'share': return L('ex.err.share');
    default: return L('common.errorTitle');
  }
}
