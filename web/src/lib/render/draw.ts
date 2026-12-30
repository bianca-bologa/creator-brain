/* The one renderer for previews and exports (prototype/js/render.js), so what you see is what you download.
   It draws the untouched photo (cover-cropped, never altered), then the look's text layers on top. Any size works:
   everything scales from the 1080 px design width. Call fontsReady(style) first. Browser-only. */
import { DEFAULT_STYLE, type LookStyle } from '@/lib/looks/style';
import { rgba } from './color';
import { legibilityApplies, legibilityFade, lineX, metrics, placeBlock, regionStatsFromPixels, type RegionStats } from './layout';
import { wordPositions, wrapText, type Line } from './text';

export type Slide = { heading: string; body?: string };
/** Photo source: an image, a canvas (sample photos) or a bitmap. */
export type Photo = (HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas) & { width: number; height: number };
/** What the renderer adjusted, as data; the caller words it (renderNoteText). */
export type RenderNote = { kind: 'fade'; dark: boolean; ratio: number } | { kind: 'tooLong' };
export type DrawOptions = { /** Draw a dimmed frame with this label instead of the text (video slides). */ placeholder?: string };

type Ctx = CanvasRenderingContext2D;

/** Gets a 2D context that is read back often (the legibility check samples pixels on every draw). */
export function context2d(canvas: HTMLCanvasElement): Ctx | null {
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * True when the canvas can no longer be read back: a photo was drawn from another origin without CORS approval
 * ("tainted"). Then the legibility check cannot measure the photo and an export would fail, so the screens say so.
 */
export function isTainted(canvas: HTMLCanvasElement): boolean {
  const ctx = context2d(canvas);
  if (!ctx) return false;
  try { ctx.getImageData(0, 0, 1, 1); return false; } catch { return true; }
}

function cover(ctx: Ctx, img: Photo | null, w: number, h: number) {
  if (!img || !img.width || !img.height) {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#3a3a44'); g.addColorStop(1, '#16161c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); return;
  }
  const ir = img.width / img.height, r = w / h;
  let sw: number, sh: number, sx: number, sy: number;
  if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; } else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) / 2; }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

export function regionStats(ctx: Ctx, x: number, y: number, w: number, h: number): RegionStats | null {
  const cx = Math.max(0, Math.round(x)), cy = Math.max(0, Math.round(y));
  const cw = Math.max(1, Math.min(ctx.canvas.width - cx, Math.round(w))), ch = Math.max(1, Math.min(ctx.canvas.height - cy, Math.round(h)));
  try { return regionStatsFromPixels(ctx.getImageData(cx, cy, cw, ch).data); } catch { return null; }
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, r)); else ctx.rect(x, y, w, h);
}

const setLetterSpacing = (ctx: Ctx, px: number) => { if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${px}px`; };

/** Draws one slide on the canvas. `style` is completed with the defaults. */
export function drawSlide(canvas: HTMLCanvasElement, img: Photo | null, slide: Slide, style: Partial<LookStyle> & { offsetY?: number }, opts: DrawOptions = {}): { notes: RenderNote[] } {
  const ctx = context2d(canvas);
  const notes: RenderNote[] = [];
  if (!ctx) return { notes };
  const s: LookStyle & { offsetY?: number } = { ...DEFAULT_STYLE, ...style };
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  cover(ctx, img, w, h);
  const m = metrics(w, h, s);
  if (opts.placeholder) {
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.font = `600 ${40 * m.k}px Inter, Helvetica, Arial, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(opts.placeholder, w / 2, h / 2); ctx.restore(); return { notes };
  }

  const heading = s.uppercase ? String(slide.heading ?? '').toUpperCase() : String(slide.heading ?? '');
  ctx.font = m.headFont; setLetterSpacing(ctx, m.letterSpacing);
  const head = wrapText(heading, m.maxW, (t) => ctx.measureText(t).width);
  ctx.font = m.bodyFont; setLetterSpacing(ctx, 0);
  const body = wrapText(slide.body ?? '', m.maxW, (t) => ctx.measureText(t).width);
  const b = placeBlock(m, s, head, body);
  const hasText = head.length > 0 || body.length > 0;

  /* Intelligent legibility: measure the photo behind the text and add the approved contrast fade if needed. */
  if (legibilityApplies(s, m.boxed, hasText)) {
    const st = regionStats(ctx, m.margin, b.y0 - m.pad, w - m.margin * 2, b.blockH + m.pad * 2);
    const fade = st ? legibilityFade(st, s.colorText) : null;
    if (fade) {
      const col = fade.dark ? '0,0,0' : '255,255,255';
      const k = m.k, st2 = fade.strength;
      let g: CanvasGradient;
      if (s.position === 'top') { g = ctx.createLinearGradient(0, 0, 0, b.y0 + b.blockH + 220 * k); g.addColorStop(0, `rgba(${col},${st2})`); g.addColorStop(0.7, `rgba(${col},${st2 * 0.6})`); g.addColorStop(1, `rgba(${col},0)`); }
      else if (s.position === 'bottom') { g = ctx.createLinearGradient(0, b.y0 - 220 * k, 0, h); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.3, `rgba(${col},${st2 * 0.6})`); g.addColorStop(1, `rgba(${col},${st2})`); }
      else { g = ctx.createLinearGradient(0, b.y0 - 200 * k, 0, b.y0 + b.blockH + 200 * k); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.5, `rgba(${col},${st2 * 0.85})`); g.addColorStop(1, `rgba(${col},0)`); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      notes.push({ kind: 'fade', dark: fade.dark, ratio: fade.ratio });
    }
  }

  if (s.textBg === 'gradient') {
    const g = s.position === 'top' ? ctx.createLinearGradient(0, 0, 0, h * 0.6) : ctx.createLinearGradient(0, h, 0, h * 0.4);
    g.addColorStop(0, rgba(s.bgColor, s.bgOpacity)); g.addColorStop(1, rgba(s.bgColor, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  if (s.textBg === 'box' && hasText) {
    ctx.fillStyle = rgba(s.bgColor, s.bgOpacity);
    rr(ctx, b.boxX, b.y0 - m.pad, b.blockW + m.pad * 2, b.blockH + m.pad * 2, s.radius * m.k); ctx.fill();
  }
  if (s.border) {
    ctx.strokeStyle = s.colorAccent; ctx.lineWidth = 5 * m.k;
    const inset = 34 * m.k; rr(ctx, inset, inset, w - inset * 2, h - inset * 2, Math.min(s.radius, 24) * m.k); ctx.stroke();
  }

  const drawLines = (lines: Line[], font: string, lh: number, color: string, size: number, y: number, ls: number) => {
    for (const ln of lines) {
      ctx.font = font; setLetterSpacing(ctx, ls);
      const x0 = lineX(m, s.align, ln.width);
      const ty = y + (lh - size) / 2;
      if (s.textBg === 'band') {
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = rgba(s.bgColor, s.bgOpacity);
        rr(ctx, x0 - m.pad, y - m.pad * 0.45, ln.width + m.pad * 2, lh + m.pad * 0.9, s.radius * m.k); ctx.fill();
      }
      const xs = wordPositions(ln, x0, ctx.measureText(' ').width);
      ln.words.forEach((wd, i) => {
        const x = xs[i] ?? x0;
        const marker = wd.hl && s.highlightStyle === 'marker';
        ctx.shadowColor = 'transparent';
        if (marker) { ctx.fillStyle = s.highlightColor; rr(ctx, x - 6 * m.k, ty - size * 0.04, wd.width + 12 * m.k, size * 1.08, 6 * m.k); ctx.fill(); }
        if (s.shadow > 0 && !marker) { ctx.shadowColor = `rgba(0,0,0,${0.35 + s.shadow * 0.4})`; ctx.shadowBlur = s.shadow * 28 * m.k; ctx.shadowOffsetY = s.shadow * 4 * m.k; }
        ctx.fillStyle = wd.hl ? (marker ? s.highlightTextColor : s.highlightStyle === 'color' ? s.highlightColor : color) : color;
        ctx.textBaseline = 'top';
        ctx.fillText(wd.w, x, ty);
        ctx.shadowColor = 'transparent';
        if (wd.hl && s.highlightStyle === 'underline') { ctx.fillStyle = s.highlightColor; ctx.fillRect(x, ty + size * 0.98, wd.width, Math.max(2, size * 0.07)); }
      });
      y += lh + m.bandGap;
    }
    return y;
  };
  let y = drawLines(head, m.headFont, m.headLH, s.colorText, m.headSize, b.y0, m.letterSpacing);
  y += b.gap;
  drawLines(body, m.bodyFont, m.bodyLH, s.colorSecondary, m.bodySize, y, 0);

  if (b.tooLong) notes.push({ kind: 'tooLong' });
  ctx.restore();
  return { notes };
}

/** RGBA pixels of a small cover-cropped copy of a photo (palette extraction, photo analysis). */
export function photoPixels(img: Photo, w = 40, h = 50): Uint8ClampedArray | null {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = context2d(c);
  if (!ctx) return null;
  cover(ctx, img, w, h);
  try { return ctx.getImageData(0, 0, w, h).data; } catch { return null; }
}

/** Sets a canvas's backing size for its CSS size and the screen density (capped at 2x). */
export function sizeCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number) {
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
}
