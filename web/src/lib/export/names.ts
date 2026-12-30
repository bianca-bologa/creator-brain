/* Export file names and the caption file (prototype exportView). Pure and client-safe.
   Names come from the post's title as an ASCII slug: diacritics removed (ă -> a, ș -> s), anything else that is not a
   letter or digit becomes "-", so every phone, computer and ZIP tool shows them the same. */

export const SLUG_MAX = 60;

/** "Înot la 6, fără chef!" -> "inot-la-6-fara-chef". Empty or symbol-only titles give the fallback. */
export function slugify(title: string, fallback = 'creator-brain'): string {
  const s = String(title ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // combining marks: ă â î ș ț and other accents
    .replace(/[şŞ]/g, 's').replace(/[ţŢ]/g, 't') // cedilla forms, in case NFD left them
    .replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cut = s.slice(0, SLUG_MAX).replace(/-+$/g, '');
  return cut || fallback;
}

export type ImageKind = 'png' | 'jpeg';
export const extOf = (k: ImageKind) => (k === 'png' ? 'png' : 'jpg');
export const mimeOf = (k: ImageKind) => (k === 'png' ? 'image/png' : 'image/jpeg');

/** The words used in file names, in the app language (ex.fileSlide, ex.fileCarousel, ex.fileCaption). */
export type NameWords = { slide: string; carousel: string; caption: string };

export type ExportNames = { slide: (i: number) => string; zip: string; caption: string };

/** "<title>-slide-01.jpg" (two digits, 1-based), "<title>-carousel.zip", "<title>-caption.txt". */
export function exportNames(title: string, kind: ImageKind, w: NameWords): ExportNames {
  const base = slugify(title);
  const word = (s: string, fb: string) => slugify(s, fb);
  return {
    slide: (i: number) => `${base}-${word(w.slide, 'slide')}-${String(i + 1).padStart(2, '0')}.${extOf(kind)}`,
    zip: `${base}-${word(w.carousel, 'carousel')}.zip`,
    caption: `${base}-${word(w.caption, 'caption')}.txt`,
  };
}

/** The text to paste under the post: caption, the call to action (unless the caption already ends with it), hashtags. */
export function captionText(caption: string, cta: string, hashtags: string): string {
  const c = caption.trim(), a = cta.trim(), h = hashtags.trim();
  const parts = [c];
  if (a && !c.toLowerCase().includes(a.toLowerCase())) parts.push(a);
  if (h) parts.push(h);
  return parts.filter(Boolean).join('\n\n');
}

/** JPEG quality: the slider's 60-100 % as the 0.6-1 that canvas.toBlob takes; PNG ignores it. */
export const JPEG_QUALITY = { min: 60, max: 100, step: 1, initial: 92 } as const;
export const qualityOf = (percent: number) => Math.min(JPEG_QUALITY.max, Math.max(JPEG_QUALITY.min, Math.round(percent))) / 100;
