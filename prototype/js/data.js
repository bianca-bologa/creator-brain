/* Static data: fonts, formats, design templates, sample photos and the demo creator (fictional). */
'use strict';

const Data = (() => {
  /* ---------- Font library ----------
     Bundled (always available, OFL): Fraunces, Inter, Plus Jakarta Sans.
     Others are fonts that ship with macOS, referenced by name with a bundled fallback. Fonts the device lacks are hidden. */
  const FB = { serif: '"Fraunces", Georgia, serif', sans: '"Inter", "Helvetica Neue", Arial, sans-serif', round: '"Plus Jakarta Sans", "Inter", sans-serif', mono: '"Courier New", monospace', hand: '"Fraunces", cursive' };
  const fnt = (name, cat, fb, bundled = false) => ({ name, cat, bundled, value: `"${name}", ${fb}` });
  /* Category ids; labels come from the dictionary (fontcat.<id>). */
  const FONT_CATS = ['serif', 'display', 'sans', 'condensed', 'rounded', 'slab', 'mono', 'hand'];
  /* Every font here must draw Romanian ă â î ș ț (comma below). Didot, Copperplate, Gill Sans, Optima, Herculanum,
     Arial Rounded MT Bold and Chalkduster were removed: on macOS they lack ș/ț or ă, so posts would mix in a fallback font. */
  const FONTS = [
    fnt('Fraunces', 'serif', 'Georgia, serif', true), fnt('New York', 'serif', FB.serif), fnt('Iowan Old Style', 'serif', FB.serif), fnt('Charter', 'serif', FB.serif),
    fnt('Hoefler Text', 'serif', FB.serif), fnt('Baskerville', 'serif', FB.serif), fnt('Big Caslon', 'serif', FB.serif), fnt('Cochin', 'serif', FB.serif), fnt('Palatino', 'serif', FB.serif), fnt('Athelas', 'serif', FB.serif), fnt('Georgia', 'serif', FB.serif),
    fnt('Bodoni 72', 'display', FB.serif), fnt('Trattatello', 'display', FB.serif),
    fnt('Inter', 'sans', 'Arial, sans-serif', true), fnt('Avenir Next', 'sans', FB.sans), fnt('Helvetica Neue', 'sans', FB.sans), fnt('Futura', 'sans', FB.sans),
    fnt('Seravek', 'sans', FB.sans), fnt('PT Sans', 'sans', FB.sans), fnt('Trebuchet MS', 'sans', FB.sans), fnt('Verdana', 'sans', FB.sans),
    fnt('DIN Condensed', 'condensed', FB.sans), fnt('DIN Alternate', 'condensed', FB.sans), fnt('Avenir Next Condensed', 'condensed', FB.sans), fnt('Impact', 'condensed', FB.sans), fnt('Arial Black', 'condensed', FB.sans), fnt('Phosphate', 'condensed', FB.sans), fnt('Arial Narrow', 'condensed', FB.sans),
    fnt('Plus Jakarta Sans', 'rounded', 'Inter, sans-serif', true), fnt('Chalkboard SE', 'rounded', FB.round),
    fnt('Rockwell', 'slab', FB.serif), fnt('Superclarendon', 'slab', FB.serif), fnt('Luminari', 'slab', FB.serif),
    fnt('American Typewriter', 'mono', FB.mono), fnt('Courier New', 'mono', 'monospace'), fnt('PT Mono', 'mono', FB.mono), fnt('Menlo', 'mono', FB.mono),
    fnt('SignPainter', 'hand', FB.hand), fnt('Bradley Hand', 'hand', FB.hand), fnt('Noteworthy', 'hand', FB.hand), fnt('Marker Felt', 'hand', FB.hand),
    fnt('Snell Roundhand', 'hand', FB.hand), fnt('Savoye LET', 'hand', FB.hand), fnt('Apple Chancery', 'hand', FB.hand), fnt('Zapfino', 'hand', FB.hand), fnt('Brush Script MT', 'hand', FB.hand),
  ];
  const fontCatLabel = (id) => L('fontcat.' + id);
  const fontByValue = (v) => FONTS.find((f) => f.value === v);
  const fontLabel = (v) => (fontByValue(v) || { name: String(v || '').split(',')[0].replace(/"/g, '') || L('font.custom') }).name;
  const F = (name) => FONTS.find((f) => f.name === name).value;

  /* Availability: compare text width against two generic fallbacks. Bundled fonts are always available.
     A device font must also draw the Romanian letters itself: if "ȘșȚțĂă" measures differently with a monospace and a
     serif fallback, at least one of them came from the fallback, so the font is hidden. */
  const availCache = {};
  function fontAvailable(f) {
    if (f.bundled) return true;
    if (f.name in availCache) return availCache[f.name];
    const c = document.createElement('canvas').getContext('2d');
    const t = 'AaBbGgQq 0123 WwMm@';
    const ok = ['monospace', 'serif'].some((g) => { c.font = `48px ${g}`; const a = c.measureText(t).width; c.font = `48px "${f.name}", ${g}`; return c.measureText(t).width !== a; });
    const ro = ok && ['Ș', 'ș', 'Ț', 'ț', 'Ă', 'ă'].every((ch) => { const w = ['monospace', 'serif'].map((g) => { c.font = `48px "${f.name}", ${g}`; return c.measureText(ch).width; }); return w[0] === w[1]; });
    return (availCache[f.name] = ok && ro);
  }
  const availableFonts = () => FONTS.filter(fontAvailable);

  /* label/desc are getters so they follow the app language. */
  const named = (o, prefix, fields = ['label']) => { fields.forEach((f) => Object.defineProperty(o, f, { get: () => L(`${prefix}.${o.id}.${f}`), enumerable: true })); return o; };
  const FORMATS = [
    { id: 'ig-post', w: 1080, h: 1350, video: false },
    { id: 'ig-carousel', w: 1080, h: 1350, video: false },
    { id: 'ig-story', w: 1080, h: 1920, video: false },
    { id: 'ig-reel', w: 1080, h: 1920, video: true },
    { id: 'tiktok', w: 1080, h: 1920, video: true },
    { id: 'yt-short', w: 1080, h: 1920, video: true },
  ].map((f) => named(f, 'format', ['label', 'desc']));
  const format = (id) => FORMATS.find((f) => f.id === id) || FORMATS[1];

  const EXPORT_SIZES = [
    { id: '1080x1350', w: 1080, h: 1350 },
    { id: '1080x1080', w: 1080, h: 1080 },
    { id: '1080x1920', w: 1080, h: 1920 },
  ].map((x) => named(x, 'size'));

  const DEFAULT_DS = {
    fontPrimary: F('Fraunces'), fontSecondary: F('Inter'),
    headWeight: 500, headStyle: 'normal', headSize: 84, bodyWeight: 400, bodySize: 38, lineHeight: 1.08, letterSpacing: 0, uppercase: false,
    colorText: '#ffffff', colorSecondary: '#f2efea', colorAccent: '#ffffff',
    highlightStyle: 'underline', highlightColor: '#f5d76e', highlightTextColor: '#111111',
    textBg: 'none', bgColor: '#111111', bgOpacity: 0.55, padding: 36, radius: 16,
    shadow: 0.3, position: 'bottom', align: 'left', margin: 84, gap: 22, border: false, legibility: true,
  };

  /* ---------- Building blocks of a look ----------
     The English names in the calls below are only reading aids for this file; the UI shows the dictionary entry
     (pairing.<id>.name, palette.<id>.name, treatment.<id>.name/desc, template.<id>.name/desc). */
  const P = (id, name, head, body, s = {}) => named({ id, head, body, style: Object.assign({ fontPrimary: F(head), fontSecondary: F(body), headWeight: 600, headStyle: 'normal', bodyWeight: 400, uppercase: false, letterSpacing: 0, lineHeight: 1.08, headSize: 84 }, s) }, 'pairing', ['name']);
  const PAIRINGS = [
    P('editorial', 'Editorial', 'Fraunces', 'Inter', { headWeight: 500 }),
    P('editorial-italic', 'Editorial italic', 'Fraunces', 'Inter', { headWeight: 400, headStyle: 'italic', headSize: 90 }),
    P('fashion', 'Fashion', 'Bodoni 72', 'Avenir Next', { headWeight: 400, uppercase: true, letterSpacing: 3, headSize: 96 }),
    P('classic', 'Classic book', 'Baskerville', 'Seravek', { headWeight: 400, headSize: 82 }),
    P('modern', 'Modern clean', 'Inter', 'Inter', { headWeight: 700, lineHeight: 1.04, headSize: 78, letterSpacing: -1 }),
    P('friendly', 'Friendly', 'Plus Jakarta Sans', 'Plus Jakarta Sans', { headWeight: 800, bodyWeight: 500, headSize: 80 }),
    P('headline', 'Headline', 'DIN Condensed', 'Inter', { headWeight: 700, uppercase: true, lineHeight: 0.95, headSize: 132, bodyWeight: 500 }),
    P('poster', 'Poster', 'Impact', 'Helvetica Neue', { headWeight: 400, uppercase: true, lineHeight: 0.98, headSize: 128, bodyWeight: 700 }),
    P('geometric', 'Geometric', 'Futura', 'Avenir Next', { headWeight: 700, headSize: 84 }),
    P('signature', 'Signature', 'SignPainter', 'Futura', { headWeight: 400, headSize: 120, lineHeight: 1, bodyWeight: 500 }),
    P('diary', 'Diary', 'American Typewriter', 'American Typewriter', { headWeight: 400, headSize: 58, lineHeight: 1.2 }),
    P('note', 'Handwritten note', 'Bradley Hand', 'Avenir Next', { headWeight: 700, headSize: 84, lineHeight: 1.1 }),
    P('luxe', 'Luxe', 'Bodoni 72', 'Avenir Next', { headWeight: 400, headStyle: 'italic', headSize: 92 }),
    P('retro', 'Retro slab', 'Rockwell', 'Avenir Next', { headWeight: 700, headSize: 80 }),
    P('sport', 'Sport condensed', 'Avenir Next Condensed', 'Avenir Next Condensed', { headWeight: 800, headStyle: 'italic', uppercase: true, lineHeight: 0.98, headSize: 104, bodyWeight: 600 }),
    P('fresh', 'Fresh serif', 'Iowan Old Style', 'Seravek', { headWeight: 600, headSize: 82 }),
    P('subtitle', 'Subtitle', 'Avenir Next', 'Avenir Next', { headWeight: 500, uppercase: true, letterSpacing: 6, headSize: 56, lineHeight: 1.25 }),
  ];
  const C = (id, name, t, s2, a, bg, hl, hlt) => named({ id, style: { colorText: t, colorSecondary: s2, colorAccent: a, bgColor: bg, highlightColor: hl, highlightTextColor: hlt } }, 'palette', ['name']);
  const PALETTES = [
    C('white', 'Clean white', '#ffffff', '#f2efea', '#ffffff', '#111111', '#f5d76e', '#111111'),
    C('ink', 'Ink on paper', '#1d1b19', '#3a3631', '#1d1b19', '#fbf8f2', '#f3c9b5', '#1d1b19'),
    C('sunrise', 'Sunrise', '#fff4e6', '#ffe8d1', '#f6a57c', '#3b1f14', '#ffb48a', '#3b1f14'),
    C('pool', 'Pool', '#ffffff', '#e6f6fb', '#7fd3ea', '#0b4f73', '#7fd3ea', '#06283a'),
    C('neon', 'Neon sport', '#ffffff', '#e9e9e9', '#c6ff3d', '#0b0b0b', '#c6ff3d', '#0b0b0b'),
    C('candy', 'Candy', '#1a1033', '#2b1d4d', '#ff8fc2', '#ff8fc2', '#3d1fff', '#ffffff'),
    C('terracotta', 'Terracotta', '#fff7f0', '#fbe6d8', '#d9774f', '#7a2e1d', '#e8a07a', '#3b140b'),
    C('navygold', 'Navy & gold', '#f7f1e8', '#e9e0d0', '#c9a96e', '#14213d', '#d8b878', '#14213d'),
    C('forest', 'Forest', '#f2f5ef', '#dfe8d8', '#9cc28a', '#1f3324', '#cfe3a8', '#1f3324'),
    C('film', 'Film', '#ffe8c2', '#f3d9b1', '#ff9a5a', '#2a1a0a', '#ff9a5a', '#2a1a0a'),
    C('blush', 'Blush', '#3b2430', '#5a3a48', '#e8a7b9', '#fde9ef', '#f6c9d6', '#3b2430'),
    C('magenta', 'Magenta pop', '#ffffff', '#ffe3f2', '#e6007e', '#e6007e', '#ffffff', '#e6007e'),
    C('mono', 'Monochrome', '#111111', '#333333', '#111111', '#ffffff', '#111111', '#ffffff'),
    C('electric', 'Electric', '#ffffff', '#dfe3ff', '#4d5bff', '#1b1f5e', '#ffd23f', '#1b1f5e'),
  ];
  const X = (id, name, desc, s) => named({ id, style: Object.assign({ textBg: 'none', highlightStyle: 'underline', border: false, shadow: 0, radius: 16, padding: 36, bgOpacity: 0.55 }, s) }, 'treatment', ['name', 'desc']);
  const TREATMENTS = [
    X('clean', 'Clean', 'Text straight on the photo, soft shadow', { shadow: 0.3 }),
    X('marker', 'Marker', 'Highlighted words like a marker pen', { highlightStyle: 'marker', shadow: 0.35 }),
    X('card', 'Soft card', 'Rounded translucent card', { textBg: 'box', radius: 28, bgOpacity: 0.55, highlightStyle: 'color' }),
    X('panel', 'Solid panel', 'Crisp opaque block', { textBg: 'box', radius: 0, bgOpacity: 1, highlightStyle: 'underline' }),
    X('bands', 'Bands', 'A strip behind every line', { textBg: 'band', radius: 4, bgOpacity: 0.92, padding: 18, highlightStyle: 'marker' }),
    X('fade', 'Cinematic fade', 'Dark fade from the edge', { textBg: 'gradient', bgOpacity: 0.85, shadow: 0.15, highlightStyle: 'color' }),
    X('framed', 'Framed', 'Thin frame around the image', { border: true, shadow: 0.3, highlightStyle: 'color' }),
    X('note', 'Note paper', 'Paper note with marker', { textBg: 'box', radius: 6, bgOpacity: 0.95, padding: 40, highlightStyle: 'marker' }),
    X('sticker', 'Sticker', 'Bold rounded sticker', { textBg: 'box', radius: 44, bgOpacity: 1, padding: 34, highlightStyle: 'color' }),
  ];
  const pairing = (id) => PAIRINGS.find((x) => x.id === id);
  const palette = (id) => PALETTES.find((x) => x.id === id);
  const treatment = (id) => TREATMENTS.find((x) => x.id === id);
  function compose(pid, cid, tid, layout = {}) {
    return Object.assign({}, DEFAULT_DS, (pairing(pid) || PAIRINGS[0]).style, (palette(cid) || PALETTES[0]).style, (treatment(tid) || TREATMENTS[0]).style, layout);
  }

  /* Starter looks: curated combinations of the blocks above. */
  const T = (id, name, desc, pid, cid, tid, layout) => named({ id, parts: { pairing: pid, palette: cid, treatment: tid }, style: compose(pid, cid, tid, layout) }, 'template', ['name', 'desc']);
  const TEMPLATES = [
    T('minimal-editorial', 'Minimalist editorial', 'Quiet serif hook, lots of air, underlined key words.', 'editorial', 'white', 'clean', {}),
    T('bold-typography', 'Bold typography', 'Huge condensed caps with a yellow marker.', 'headline', 'white', 'marker', { position: 'center', align: 'center' }),
    T('modern-lifestyle', 'Modern lifestyle', 'Friendly sans on a soft rounded card.', 'friendly', 'white', 'card', {}),
    T('magazine', 'Magazine / editorial', 'Fashion serif in caps, framed like a cover.', 'fashion', 'white', 'framed', { position: 'top', align: 'center' }),
    T('sporty', 'Sporty and energetic', 'Italic condensed caps on black bands, neon highlights.', 'sport', 'neon', 'bands', {}),
    T('playful', 'Playful and colourful', 'Chunky rounded type on a candy sticker.', 'friendly', 'candy', 'sticker', { position: 'center', align: 'center' }),
    T('minimal-bw', 'Minimal black and white', 'Clean sans on a crisp white panel.', 'modern', 'ink', 'panel', { headWeight: 400 }),
    T('cinematic', 'Cinematic', 'Subtitle-style spaced caps over a dark fade.', 'subtitle', 'film', 'fade', { align: 'center' }),
    T('elegant-premium', 'Elegant and premium', 'Italic Bodoni, gold accents, thin frame.', 'luxe', 'navygold', 'framed', { position: 'center', align: 'center' }),
    T('personal-diary', 'Personal diary', 'Typewriter notes on warm paper.', 'diary', 'ink', 'note', { position: 'top' }),
    T('vintage-film', 'Vintage film', 'Retro slab over a warm film fade.', 'retro', 'film', 'fade', {}),
    T('bold-storytelling', 'Bold Instagram storytelling', 'Heavy rounded type on magenta bands, top-left.', 'friendly', 'magenta', 'bands', { position: 'top' }),
    T('signature-sunrise', 'Signature', 'Hand-painted script hook with a clean sans.', 'signature', 'sunrise', 'clean', {}),
    T('fresh-pool', 'Fresh and calm', 'Soft serif and cool colours on a light card.', 'fresh', 'pool', 'card', {}),
  ];
  const template = (id) => TEMPLATES.find((t) => t.id === id);

  /* [id, title] pairs; titles follow the app language. */
  const STRATEGY_IDS = ['positioning', 'uvp', 'audience', 'personas', 'pillars', 'formats', 'frequency', 'community', 'growth', 'partnerships', 'monetisation', 'tone', 'series', 'experiments'];
  const strategySections = () => STRATEGY_IDS.map((k) => [k, L('strategy.sec.' + k)]);

  /* ---------- Procedural sample photos (no network, no real people) ---------- */
  function scene(kind, w = 1080, h = 1350) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    const lin = (stops, x0 = 0, y0 = 0, x1 = 0, y1 = h) => { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; };
    const rnd = mulberry(kind.length * 977);
    if (kind === 'alarm') {
      g.fillStyle = lin([[0, '#0d1220'], [1, '#1b2338']]); g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(120,140,200,0.08)'; for (let i = 0; i < 6; i++) g.fillRect(0, h * 0.62 + i * 40, w, 18);
      g.fillStyle = '#2a3350'; roundRect(g, w * 0.18, h * 0.66, w * 0.64, h * 0.2, 40); g.fill();
      const rg = g.createRadialGradient(w * 0.5, h * 0.6, 10, w * 0.5, h * 0.6, 380); rg.addColorStop(0, 'rgba(160,200,255,0.55)'); rg.addColorStop(1, 'rgba(160,200,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
      g.fillStyle = '#0a0d16'; roundRect(g, w * 0.4, h * 0.5, w * 0.2, h * 0.2, 26); g.fill();
      g.fillStyle = '#bcd4ff'; g.font = `600 ${w * 0.055}px Helvetica, Arial`; g.textAlign = 'center'; g.fillText('5:45', w * 0.5, h * 0.6);
    } else if (kind === 'pool') {
      g.fillStyle = lin([[0, '#f4b59a'], [0.32, '#f9d7b8'], [0.36, '#7fc4d8'], [1, '#1f6f92']]); g.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) { const x = (i + 0.5) * (w / 7); g.strokeStyle = i % 2 ? '#e94f4f' : '#ffffff'; g.lineWidth = 10; g.setLineDash([22, 18]); g.beginPath(); g.moveTo(w / 2 + (x - w / 2) * 0.35, h * 0.36); g.lineTo(x + (x - w / 2) * 0.8, h); g.stroke(); }
      g.setLineDash([]);
      for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.12})`; g.beginPath(); g.ellipse(rnd() * w, h * 0.4 + rnd() * h * 0.6, 20 + rnd() * 60, 4 + rnd() * 8, 0, 0, 7); g.fill(); }
    } else if (kind === 'water') {
      g.fillStyle = lin([[0, '#2aa3c9'], [1, '#0b4f73']]); g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(255,255,255,${0.04 + rnd() * 0.14})`; g.lineWidth = 2 + rnd() * 5; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.ellipse(x, y, 30 + rnd() * 80, 12 + rnd() * 30, rnd() * 3, 0, 7); g.stroke(); }
      g.fillStyle = 'rgba(255,214,180,0.85)'; g.beginPath(); g.ellipse(w * 0.55, h * 0.42, w * 0.12, h * 0.07, -0.3, 0, 7); g.fill();
      g.fillStyle = '#1c1c28'; g.beginPath(); g.ellipse(w * 0.55, h * 0.385, w * 0.1, h * 0.04, -0.3, 3.2, 6.2); g.fill();
    } else if (kind === 'towel') {
      g.fillStyle = lin([[0, '#efe3d3'], [1, '#c9ad8d']]); g.fillRect(0, 0, w, h);
      g.fillStyle = '#f7f4ef'; roundRect(g, w * 0.08, h * 0.42, w * 0.6, h * 0.38, 30); g.fill();
      g.strokeStyle = '#7fb3c9'; g.lineWidth = 18; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(w * 0.08, h * (0.5 + i * 0.05)); g.lineTo(w * 0.68, h * (0.5 + i * 0.05)); g.stroke(); }
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(w * 0.78, h * 0.62, w * 0.11, w * 0.11, 0, 0, 7); g.fill();
      g.fillStyle = '#6b4a2f'; g.beginPath(); g.ellipse(w * 0.78, h * 0.62, w * 0.085, w * 0.085, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 6; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(w * (0.74 + i * 0.04), h * 0.52); g.bezierCurveTo(w * (0.72 + i * 0.04), h * 0.47, w * (0.77 + i * 0.04), h * 0.45, w * (0.75 + i * 0.04), h * 0.4); g.stroke(); }
    } else if (kind === 'sunrise') {
      g.fillStyle = lin([[0, '#fde7c8'], [0.55, '#fbc79a'], [0.56, '#a8d8e8'], [1, '#e8f4f6']]); g.fillRect(0, 0, w, h);
      const sg = g.createRadialGradient(w * 0.5, h * 0.55, 10, w * 0.5, h * 0.55, w * 0.35); sg.addColorStop(0, 'rgba(255,255,240,1)'); sg.addColorStop(1, 'rgba(255,230,190,0)');
      g.fillStyle = sg; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 40; i++) g.fillRect(rnd() * w, h * 0.57 + rnd() * h * 0.4, 40 + rnd() * 120, 3);
      g.fillStyle = '#3b4a52'; g.beginPath(); g.ellipse(w * 0.3, h * 0.78, w * 0.05, h * 0.11, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(w * 0.3, h * 0.65, w * 0.035, w * 0.035, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(w * 0.4, h * 0.82, w * 0.035, h * 0.07, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(w * 0.4, h * 0.73, w * 0.025, w * 0.025, 0, 0, 7); g.fill();
    } else {
      g.fillStyle = lin([[0, '#e9e4dc'], [1, '#bfb6a8']]); g.fillRect(0, 0, w, h);
    }
    return c;
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  const SAMPLE_KINDS = ['alarm', 'pool', 'water', 'towel', 'sunrise'];
  /* [scene, file name]; file names are localized (sample.file.<scene>). */
  const sampleSet = () => SAMPLE_KINDS.map((k, i) => [k, `0${i + 1}-${L('sample.file.' + k)}.jpg`]);
  const sceneCache = {};
  function sceneImage(kind) {
    if (!sceneCache[kind]) {
      sceneCache[kind] = new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.src = scene(kind).toDataURL('image/jpeg', 0.88); });
    }
    return sceneCache[kind];
  }
  const sceneBlob = (kind) => new Promise((res) => scene(kind).toBlob(res, 'image/jpeg', 0.9));

  /* The sample story and the demo creator live in the dictionaries (demo.story, demo.creator), so each language has its own
     fictional creator writing natively in it. Everything in them is invented. */
  return {
    FONTS, FONT_CATS, fontCatLabel, fontLabel, fontByValue, fontAvailable, availableFonts, PAIRINGS, PALETTES, TREATMENTS, pairing, palette, treatment, compose, FORMATS, format, EXPORT_SIZES, DEFAULT_DS, TEMPLATES, template, scene, sceneImage, sceneBlob,
    get STRATEGY_SECTIONS() { return strategySections(); },
    get SAMPLE_SET() { return sampleSet(); },
    get SAMPLE_STORY() { return I18n.val('demo.story'); },
    get DEMO() { return I18n.val('demo.creator'); },
  };
})();
