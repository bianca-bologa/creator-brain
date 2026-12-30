/* One renderer for previews and exports, so what you see is exactly what you download.
   It draws the untouched photo, then the look's text layers on top. */
'use strict';

const Render = (() => {
  const BASE = 1080;

  /* Canvas text does not trigger web-font downloads the way HTML does, and the Romanian letters ă ș ț live in the
     separate latin-ext files. Load both subsets of the look's fonts before drawing, or the first paint (and an export)
     would use a fallback font for those letters. */
  const SAMPLE = 'AaBb ȘȚșțĂăÂâÎî';
  const fontCache = new Map();
  function loadFont(spec) {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    if (!fontCache.has(spec)) fontCache.set(spec, Promise.race([document.fonts.load(spec, SAMPLE).catch(() => null), new Promise((r) => setTimeout(r, 2500))]));
    return fontCache.get(spec);
  }
  function ready(ds, slide) {
    const s = Object.assign({}, Data.DEFAULT_DS, ds || {}, (slide && slide.style) || {});
    return Promise.all([
      loadFont(`${s.headStyle === 'italic' ? 'italic ' : ''}${s.headWeight} 40px ${s.fontPrimary}`),
      loadFont(`${s.bodyWeight} 40px ${s.fontSecondary}`),
    ]);
  }

  function cover(ctx, img, w, h) {
    if (!img) {
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#3a3a44'); g.addColorStop(1, '#16161c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); return;
    }
    const ir = img.width / img.height, r = w / h;
    let sw, sh, sx, sy;
    if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; } else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) / 2; }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  }

  /* Splits on whitespace and on *highlight* markers. A piece that touches the previous one with no space between
     (e.g. the "." in "*chef*.") is marked `glue`: drawn right after it and never moved to a new line on its own. */
  function words(text) {
    const out = []; let hl = false, gap = true;
    String(text || '').split(/(\*)/).forEach((t) => {
      if (t === '*') { hl = !hl; return; }
      if (/^\s/.test(t)) gap = true;
      t.split(/\s+/).forEach((w, i) => {
        if (i > 0) gap = true;
        if (w) { out.push({ w, hl, glue: !gap && out.length > 0 }); gap = false; }
      });
      if (/\s$/.test(t)) gap = true;
    });
    return out;
  }

  function wrap(ctx, text, maxW) {
    const lines = [];
    String(text || '').split('\n').forEach((para) => {
      const ws = words(para);
      if (!ws.length) return;
      const space = ctx.measureText(' ').width;
      let line = [], width = 0;
      ws.forEach((wd, i) => {
        wd.width = ctx.measureText(wd.w).width;
        if (wd.glue && line.length) { line.push(wd); width += wd.width; return; }
        /* Width of this word plus any pieces glued to it, so "acțiunii." moves to the next line as one unit. */
        let unit = wd.width;
        for (let j = i + 1; j < ws.length && ws[j].glue; j++) unit += ctx.measureText(ws[j].w).width;
        if (line.length && width + space + unit > maxW) { lines.push({ words: line, width }); line = []; width = 0; }
        if (line.length) width += space;
        line.push(wd); width += wd.width;
      });
      if (line.length) lines.push({ words: line, width });
    });
    return lines;
  }

  const hexRgb = (hex) => { const m = String(hex).replace('#', ''); const n = parseInt(m.length === 3 ? m.split('').map((x) => x + x).join('') : m, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const chan = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lumRgb = ([r, g, b]) => 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
  const lumHex = (h) => lumRgb(hexRgb(h));
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const rgba = (hex, a) => { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; };

  function regionStats(ctx, x, y, w, h) {
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.max(1, Math.min(ctx.canvas.width - x, Math.round(w))); h = Math.max(1, Math.min(ctx.canvas.height - y, Math.round(h)));
    try {
      const d = ctx.getImageData(x, y, w, h).data;
      let sum = 0, sq = 0, n = 0;
      for (let i = 0; i < d.length; i += 4 * 9) { const l = lumRgb([d[i], d[i + 1], d[i + 2]]); sum += l; sq += l * l; n++; }
      const mean = sum / n; return { mean, std: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
    } catch { return null; }
  }

  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, r)); else ctx.rect(x, y, w, h); }

  /* Draw one slide. Returns notes about intelligent adjustments. */
  function draw(canvas, img, slide, ds, opts = {}) {
    const w = canvas.width, h = canvas.height, k = w / BASE;
    const s = Object.assign({}, Data.DEFAULT_DS, ds || {}, (slide && slide.style) || {});
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    cover(ctx, img, w, h);
    const notes = [];
    if (opts.videoPlaceholder) {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff'; ctx.font = `600 ${40 * k}px Helvetica, Arial`; ctx.textAlign = 'center';
      ctx.fillText(L('render.video'), w / 2, h / 2); ctx.restore(); return { notes };
    }

    const tall = h / w > 1.6;
    const safeTop = tall ? 210 * k : 0, safeBottom = tall ? 320 * k : 0;
    const boxed = s.textBg === 'box' || s.textBg === 'band';
    const pad = boxed ? s.padding * k : 0;
    const margin = s.margin * k;
    const maxW = w - margin * 2 - pad * 2;
    const headFont = `${s.headStyle === 'italic' ? 'italic ' : ''}${s.headWeight} ${s.headSize * k}px ${s.fontPrimary}`;
    const bodyFont = `${s.bodyWeight} ${s.bodySize * k}px ${s.fontSecondary}`;
    const heading = s.uppercase ? String(slide.heading || '').toUpperCase() : slide.heading || '';

    const setLS = (px) => { if ('letterSpacing' in ctx) ctx.letterSpacing = px + 'px'; };
    ctx.font = headFont; setLS(s.letterSpacing * k);
    const hl = wrap(ctx, heading, maxW);
    ctx.font = bodyFont; setLS(0);
    const bl = wrap(ctx, slide.body || '', maxW);
    const hLH = s.headSize * k * s.lineHeight, bLH = s.bodySize * k * 1.32;
    const bandGap = s.textBg === 'band' ? pad * 0.9 : 0;
    const gap = hl.length && bl.length ? s.gap * k : 0;
    const blockH = hl.length * (hLH + bandGap) + gap + bl.length * (bLH + bandGap);
    const blockW = Math.max(0, ...hl.map((l) => l.width), ...bl.map((l) => l.width));

    let y0;
    if (s.position === 'top') y0 = margin + safeTop + pad;
    else if (s.position === 'center') y0 = (h - blockH) / 2;
    else y0 = h - margin - safeBottom - pad - blockH;

    const lineX = (lw) => (s.align === 'center' ? (w - lw) / 2 : s.align === 'right' ? w - margin - pad - lw : margin + pad);
    const boxX = s.align === 'center' ? (w - blockW) / 2 - pad : s.align === 'right' ? w - margin - blockW - 2 * pad : margin;

    // Intelligent legibility: measure the photo behind the text and add an approved contrast treatment if needed.
    if (s.legibility && (hl.length || bl.length) && !(boxed && s.bgOpacity >= 0.6)) {
      const st = regionStats(ctx, margin, y0 - pad, w - margin * 2, blockH + pad * 2);
      if (st) {
        const tl = lumHex(s.colorText);
        const cr = contrast(st.mean, tl);
        if (cr < 3.2 || (st.std > 0.2 && cr < 6)) {
          const dark = tl > 0.4;
          const col = dark ? '0,0,0' : '255,255,255';
          const strength = Math.min(0.72, 0.38 + (3.2 - Math.min(cr, 3.2)) * 0.12 + (st.std > 0.2 ? 0.1 : 0));
          let g;
          if (s.position === 'top') { g = ctx.createLinearGradient(0, 0, 0, y0 + blockH + 220 * k); g.addColorStop(0, `rgba(${col},${strength})`); g.addColorStop(0.7, `rgba(${col},${strength * 0.6})`); g.addColorStop(1, `rgba(${col},0)`); }
          else if (s.position === 'bottom') { g = ctx.createLinearGradient(0, y0 - 220 * k, 0, h); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.3, `rgba(${col},${strength * 0.6})`); g.addColorStop(1, `rgba(${col},${strength})`); }
          else { g = ctx.createLinearGradient(0, y0 - 200 * k, 0, y0 + blockH + 200 * k); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.5, `rgba(${col},${strength * 0.85})`); g.addColorStop(1, `rgba(${col},0)`); }
          ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          notes.push(L(dark ? 'render.fadeDark' : 'render.fadeLight', { ratio: I18n.num(cr, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }));
        }
      }
    }

    if (s.textBg === 'gradient') {
      const g = s.position === 'top' ? ctx.createLinearGradient(0, 0, 0, h * 0.6) : ctx.createLinearGradient(0, h, 0, h * 0.4);
      g.addColorStop(0, rgba(s.bgColor, s.bgOpacity)); g.addColorStop(1, rgba(s.bgColor, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (s.textBg === 'box' && (hl.length || bl.length)) {
      ctx.fillStyle = rgba(s.bgColor, s.bgOpacity);
      rr(ctx, boxX, y0 - pad, blockW + pad * 2, blockH + pad * 2, s.radius * k); ctx.fill();
    }
    if (s.border) {
      ctx.strokeStyle = s.colorAccent; ctx.lineWidth = 5 * k;
      const inset = 34 * k; rr(ctx, inset, inset, w - inset * 2, h - inset * 2, Math.min(s.radius, 24) * k); ctx.stroke();
    }

    function drawLines(lines, font, lh, color, size, y, ls) {
      lines.forEach((ln) => {
        ctx.font = font; setLS(ls);
        const x0 = lineX(ln.width);
        const ty = y + (lh - size) / 2;
        if (s.textBg === 'band') {
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = rgba(s.bgColor, s.bgOpacity);
          rr(ctx, x0 - pad, y - pad * 0.45, ln.width + pad * 2, lh + pad * 0.9, s.radius * k); ctx.fill();
        }
        const space = ctx.measureText(' ').width;
        let x = x0;
        ln.words.forEach((wd, wi) => {
          if (wi > 0 && !wd.glue) x += space;
          ctx.shadowColor = 'transparent';
          if (wd.hl && s.highlightStyle === 'marker') { ctx.fillStyle = s.highlightColor; rr(ctx, x - 6 * k, ty - size * 0.04, wd.width + 12 * k, size * 1.08, 6 * k); ctx.fill(); }
          if (s.shadow > 0 && !(wd.hl && s.highlightStyle === 'marker')) { ctx.shadowColor = `rgba(0,0,0,${0.35 + s.shadow * 0.4})`; ctx.shadowBlur = s.shadow * 28 * k; ctx.shadowOffsetY = s.shadow * 4 * k; }
          ctx.fillStyle = wd.hl ? (s.highlightStyle === 'marker' ? s.highlightTextColor : s.highlightStyle === 'color' ? s.highlightColor : color) : color;
          ctx.textBaseline = 'top';
          ctx.fillText(wd.w, x, ty);
          ctx.shadowColor = 'transparent';
          if (wd.hl && s.highlightStyle === 'underline') { ctx.fillStyle = s.highlightColor; ctx.fillRect(x, ty + size * 0.98, wd.width, Math.max(2, size * 0.07)); }
          x += wd.width;
        });
        y += lh + bandGap;
      });
      return y;
    }
    let y = drawLines(hl, headFont, hLH, s.colorText, s.headSize * k, y0, s.letterSpacing * k);
    y += gap;
    drawLines(bl, bodyFont, bLH, s.colorSecondary, s.bodySize * k, y, 0);

    if (y0 < (s.position === 'top' ? 0 : margin * 0.3) || y0 + blockH > h) notes.push(L('render.tooLong'));
    ctx.restore();
    return { notes };
  }

  /* Image understanding (local, pixel-based): brightness, tone, and the calmest area for text. */
  function analyze(img) {
    if (!img) return null;
    const c = document.createElement('canvas'); c.width = 36; c.height = 45;
    const ctx = c.getContext('2d'); cover(ctx, img, 36, 45);
    const d = ctx.getImageData(0, 0, 36, 45).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    r /= n; g /= n; b /= n;
    const lum = lumRgb([r, g, b]);
    const zones = { top: regionStats(ctx, 0, 0, 36, 15), center: regionStats(ctx, 0, 15, 36, 15), bottom: regionStats(ctx, 0, 30, 36, 15) };
    const calm = Object.entries(zones).sort((a, b2) => a[1].std - b2[1].std)[0][0];
    const tone = b > r + 15 && b > g ? 'cool' : r > b + 20 ? 'warm' : g > r + 10 && g > b ? 'green' : 'neutral';
    const brightness = lum > 0.45 ? 'bright' : lum > 0.18 ? 'mid' : 'dark';
    const std = Object.fromEntries(Object.entries(zones).map(([k, v]) => [k, v.std]));
    /* brightness, tone and calm are ids; the summary is written in the app language at analysis time. */
    return { brightness, tone, calm, std, lum, summary: L('render.photoSummary', { brightness: L('render.bright.' + brightness), tone: L('render.tone.' + tone), area: L('posTo.' + calm) }) };
  }

  /* ---------- Export ---------- */
  async function toBlob(img, slide, ds, w, h, type, quality) {
    await ready(ds, slide);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c, img, slide, ds);
    return new Promise((res) => c.toBlob(res, type, quality));
  }

  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  /* Minimal store-only ZIP writer. */
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach((f) => {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    });
    const cdSize = central.reduce((a, p) => a + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  return { draw, ready, analyze, toBlob, zip, lumHex, contrast };
})();
