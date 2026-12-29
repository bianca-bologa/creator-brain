/* Static data: fonts, formats, design templates, sample photos and the demo creator (fictional). */
'use strict';

const Data = (() => {
  /* ---------- Font library ----------
     Bundled (always available, OFL): Fraunces, Inter, Plus Jakarta Sans.
     Others are fonts that ship with macOS, referenced by name with a bundled fallback. Fonts the device lacks are hidden. */
  const FB = { serif: '"Fraunces", Georgia, serif', sans: '"Inter", "Helvetica Neue", Arial, sans-serif', round: '"Plus Jakarta Sans", "Inter", sans-serif', mono: '"Courier New", monospace', hand: '"Fraunces", cursive' };
  const fnt = (name, cat, fb, bundled = false) => ({ name, cat, bundled, value: `"${name}", ${fb}` });
  const FONT_CATS = ['Serif', 'Display serif', 'Sans', 'Condensed & heavy', 'Rounded & friendly', 'Slab & retro', 'Typewriter & mono', 'Handwritten & script'];
  const FONTS = [
    fnt('Fraunces', 'Serif', 'Georgia, serif', true), fnt('New York', 'Serif', FB.serif), fnt('Iowan Old Style', 'Serif', FB.serif), fnt('Charter', 'Serif', FB.serif),
    fnt('Hoefler Text', 'Serif', FB.serif), fnt('Baskerville', 'Serif', FB.serif), fnt('Big Caslon', 'Serif', FB.serif), fnt('Cochin', 'Serif', FB.serif), fnt('Palatino', 'Serif', FB.serif), fnt('Athelas', 'Serif', FB.serif), fnt('Georgia', 'Serif', FB.serif),
    fnt('Didot', 'Display serif', FB.serif), fnt('Bodoni 72', 'Display serif', FB.serif), fnt('Copperplate', 'Display serif', FB.serif), fnt('Trattatello', 'Display serif', FB.serif),
    fnt('Inter', 'Sans', 'Arial, sans-serif', true), fnt('Avenir Next', 'Sans', FB.sans), fnt('Helvetica Neue', 'Sans', FB.sans), fnt('Futura', 'Sans', FB.sans), fnt('Gill Sans', 'Sans', FB.sans),
    fnt('Optima', 'Sans', FB.sans), fnt('Seravek', 'Sans', FB.sans), fnt('PT Sans', 'Sans', FB.sans), fnt('Trebuchet MS', 'Sans', FB.sans), fnt('Verdana', 'Sans', FB.sans),
    fnt('DIN Condensed', 'Condensed & heavy', FB.sans), fnt('DIN Alternate', 'Condensed & heavy', FB.sans), fnt('Avenir Next Condensed', 'Condensed & heavy', FB.sans), fnt('Impact', 'Condensed & heavy', FB.sans), fnt('Arial Black', 'Condensed & heavy', FB.sans), fnt('Phosphate', 'Condensed & heavy', FB.sans), fnt('Arial Narrow', 'Condensed & heavy', FB.sans),
    fnt('Plus Jakarta Sans', 'Rounded & friendly', 'Inter, sans-serif', true), fnt('Arial Rounded MT Bold', 'Rounded & friendly', FB.round), fnt('Chalkboard SE', 'Rounded & friendly', FB.round),
    fnt('Rockwell', 'Slab & retro', FB.serif), fnt('Superclarendon', 'Slab & retro', FB.serif), fnt('Herculanum', 'Slab & retro', FB.serif), fnt('Luminari', 'Slab & retro', FB.serif),
    fnt('American Typewriter', 'Typewriter & mono', FB.mono), fnt('Courier New', 'Typewriter & mono', 'monospace'), fnt('PT Mono', 'Typewriter & mono', FB.mono), fnt('Menlo', 'Typewriter & mono', FB.mono),
    fnt('SignPainter', 'Handwritten & script', FB.hand), fnt('Bradley Hand', 'Handwritten & script', FB.hand), fnt('Noteworthy', 'Handwritten & script', FB.hand), fnt('Marker Felt', 'Handwritten & script', FB.hand),
    fnt('Chalkduster', 'Handwritten & script', FB.hand), fnt('Snell Roundhand', 'Handwritten & script', FB.hand), fnt('Savoye LET', 'Handwritten & script', FB.hand), fnt('Apple Chancery', 'Handwritten & script', FB.hand), fnt('Zapfino', 'Handwritten & script', FB.hand), fnt('Brush Script MT', 'Handwritten & script', FB.hand),
  ];
  const fontByValue = (v) => FONTS.find((f) => f.value === v);
  const fontLabel = (v) => (fontByValue(v) || { name: String(v || '').split(',')[0].replace(/"/g, '') || 'Custom' }).name;
  const F = (name) => FONTS.find((f) => f.name === name).value;

  /* Availability: compare text width against two generic fallbacks. Bundled fonts are always available. */
  const availCache = {};
  function fontAvailable(f) {
    if (f.bundled) return true;
    if (f.name in availCache) return availCache[f.name];
    const c = document.createElement('canvas').getContext('2d');
    const t = 'AaBbGgQq 0123 WwMm@';
    const ok = ['monospace', 'serif'].some((g) => { c.font = `48px ${g}`; const a = c.measureText(t).width; c.font = `48px "${f.name}", ${g}`; return c.measureText(t).width !== a; });
    return (availCache[f.name] = ok);
  }
  const availableFonts = () => FONTS.filter(fontAvailable);

  const FORMATS = [
    { id: 'ig-post', label: 'Instagram post', desc: 'Single image', w: 1080, h: 1350, video: false },
    { id: 'ig-carousel', label: 'Instagram carousel', desc: 'Up to 10 slides', w: 1080, h: 1350, video: false },
    { id: 'ig-story', label: 'Instagram Story', desc: 'Vertical, 9:16', w: 1080, h: 1920, video: false },
    { id: 'ig-reel', label: 'Instagram Reel', desc: 'Video export later', w: 1080, h: 1920, video: true },
    { id: 'tiktok', label: 'TikTok video', desc: 'Video export later', w: 1080, h: 1920, video: true },
    { id: 'yt-short', label: 'YouTube Short', desc: 'Video export later', w: 1080, h: 1920, video: true },
  ];
  const format = (id) => FORMATS.find((f) => f.id === id) || FORMATS[1];

  const EXPORT_SIZES = [
    { id: '1080x1350', label: 'Portrait 4:5 · 1080 × 1350', w: 1080, h: 1350 },
    { id: '1080x1080', label: 'Square 1:1 · 1080 × 1080', w: 1080, h: 1080 },
    { id: '1080x1920', label: 'Story / Reel 9:16 · 1080 × 1920', w: 1080, h: 1920 },
  ];

  const DEFAULT_DS = {
    fontPrimary: F('Fraunces'), fontSecondary: F('Inter'),
    headWeight: 500, headStyle: 'normal', headSize: 84, bodyWeight: 400, bodySize: 38, lineHeight: 1.08, letterSpacing: 0, uppercase: false,
    colorText: '#ffffff', colorSecondary: '#f2efea', colorAccent: '#ffffff',
    highlightStyle: 'underline', highlightColor: '#f5d76e', highlightTextColor: '#111111',
    textBg: 'none', bgColor: '#111111', bgOpacity: 0.55, padding: 36, radius: 16,
    shadow: 0.3, position: 'bottom', align: 'left', margin: 84, gap: 22, border: false, legibility: true,
  };

  /* ---------- Building blocks of a look ---------- */
  const P = (id, name, head, body, s = {}) => ({ id, name, head, body, style: Object.assign({ fontPrimary: F(head), fontSecondary: F(body), headWeight: 600, headStyle: 'normal', bodyWeight: 400, uppercase: false, letterSpacing: 0, lineHeight: 1.08, headSize: 84 }, s) });
  const PAIRINGS = [
    P('editorial', 'Editorial', 'Fraunces', 'Inter', { headWeight: 500 }),
    P('editorial-italic', 'Editorial italic', 'Fraunces', 'Inter', { headWeight: 400, headStyle: 'italic', headSize: 90 }),
    P('fashion', 'Fashion', 'Didot', 'Avenir Next', { headWeight: 400, uppercase: true, letterSpacing: 3, headSize: 96 }),
    P('classic', 'Classic book', 'Baskerville', 'Gill Sans', { headWeight: 400, headSize: 82 }),
    P('modern', 'Modern clean', 'Inter', 'Inter', { headWeight: 700, lineHeight: 1.04, headSize: 78, letterSpacing: -1 }),
    P('friendly', 'Friendly', 'Plus Jakarta Sans', 'Plus Jakarta Sans', { headWeight: 800, bodyWeight: 500, headSize: 80 }),
    P('headline', 'Headline', 'DIN Condensed', 'Inter', { headWeight: 700, uppercase: true, lineHeight: 0.95, headSize: 132, bodyWeight: 500 }),
    P('poster', 'Poster', 'Impact', 'Helvetica Neue', { headWeight: 400, uppercase: true, lineHeight: 0.98, headSize: 128, bodyWeight: 700 }),
    P('geometric', 'Geometric', 'Futura', 'Avenir Next', { headWeight: 700, headSize: 84 }),
    P('signature', 'Signature', 'SignPainter', 'Futura', { headWeight: 400, headSize: 120, lineHeight: 1, bodyWeight: 500 }),
    P('diary', 'Diary', 'American Typewriter', 'American Typewriter', { headWeight: 400, headSize: 58, lineHeight: 1.2 }),
    P('note', 'Handwritten note', 'Bradley Hand', 'Avenir Next', { headWeight: 700, headSize: 84, lineHeight: 1.1 }),
    P('luxe', 'Luxe', 'Bodoni 72', 'Optima', { headWeight: 400, headStyle: 'italic', headSize: 92 }),
    P('retro', 'Retro slab', 'Rockwell', 'Gill Sans', { headWeight: 700, headSize: 80 }),
    P('sport', 'Sport condensed', 'Avenir Next Condensed', 'Avenir Next Condensed', { headWeight: 800, headStyle: 'italic', uppercase: true, lineHeight: 0.98, headSize: 104, bodyWeight: 600 }),
    P('fresh', 'Fresh serif', 'Iowan Old Style', 'Seravek', { headWeight: 600, headSize: 82 }),
    P('subtitle', 'Subtitle', 'Avenir Next', 'Avenir Next', { headWeight: 500, uppercase: true, letterSpacing: 6, headSize: 56, lineHeight: 1.25 }),
  ];
  const C = (id, name, t, s2, a, bg, hl, hlt) => ({ id, name, style: { colorText: t, colorSecondary: s2, colorAccent: a, bgColor: bg, highlightColor: hl, highlightTextColor: hlt } });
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
  const X = (id, name, desc, s) => ({ id, name, desc, style: Object.assign({ textBg: 'none', highlightStyle: 'underline', border: false, shadow: 0, radius: 16, padding: 36, bgOpacity: 0.55 }, s) });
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
  const T = (id, name, desc, pid, cid, tid, layout) => ({ id, name, desc, parts: { pairing: pid, palette: cid, treatment: tid }, style: compose(pid, cid, tid, layout) });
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

  const STRATEGY_SECTIONS = [
    ['positioning', 'Creator positioning'], ['uvp', 'Unique value proposition'], ['audience', 'Target audience profile'],
    ['personas', 'Audience personas'], ['pillars', 'Content pillars'], ['formats', 'Recommended content formats'],
    ['frequency', 'Publishing frequency'], ['community', 'Community-building strategy'], ['growth', 'Follower growth strategy'],
    ['partnerships', 'Brand partnership strategy'], ['monetisation', 'Monetisation roadmap'], ['tone', 'Tone of voice'],
    ['series', 'Recurring themes and series'], ['experiments', 'Content experiments'],
  ];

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

  const SAMPLE_SET = [
    ['alarm', '01-alarm-5-45.jpg'], ['pool', '02-empty-pool.jpg'], ['water', '03-first-length.jpg'], ['towel', '04-towel-and-coffee.jpg'], ['sunrise', '05-walk-home.jpg'],
  ];
  const sceneCache = {};
  function sceneImage(kind) {
    if (!sceneCache[kind]) {
      sceneCache[kind] = new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.src = scene(kind).toDataURL('image/jpeg', 0.88); });
    }
    return sceneCache[kind];
  }
  const sceneBlob = (kind) => new Promise((res) => scene(kind).toBlob(res, 'image/jpeg', 0.9));

  const SAMPLE_STORY = {
    story: "These pictures were taken this morning at 6 AM at the swimming pool. I had absolutely no motivation to wake up and go swimming, but I did it anyway. Now I feel good about myself because I managed to do something for myself before the day even started. I want to communicate that motivation doesn't always come before action. Sometimes you just need to show up.",
    happened: 'Alarm at 5:45, almost turned it off. Pool was nearly empty. Swam 1.5 km, coffee after, walked home at sunrise before the kids woke up.',
    emotion: 'Quiet pride, a bit of humour about how hard getting up was',
    message: "Motivation doesn't always come before action. Sometimes you just need to show up.",
    reaction: 'Other moms recognise themselves and share their own "showed up anyway" moments',
    particular: '', instructions: 'Keep it real, no preachy fitness talk.',
  };

  /* Fictional demo creator: everything here is invented. */
  const DEMO = {
    info: { name: 'Maya Lind – Instagram', creator: 'Maya Lind', handle: 'maya.moves.mom', platform: 'Instagram', url: 'instagram.com/maya.moves.mom', followers: 690, country: 'Romania', language: 'English', status: 'growing' },
    profile: {
      enjoy: 'I enjoy running, cycling, swimming, travelling with my kids, doing funny things with my children, sharing the reality of motherhood, talking about everyday responsibilities as a mom, sharing my fitness journey, and encouraging other women to prioritize themselves.',
      different: "I'm not a fitness influencer with a perfect routine. I train between school runs, with two kids under 8, and I show the messy version.",
      topics: 'Training with little time, mom guilt, family trips on a budget, races I almost skipped, funny things my kids say',
      camera: 'Me training, my face, our trips. My kids from behind or far away, never close-up faces.',
      refuse: 'Diet culture, before/after body shots, anything that shames other moms, my kids crying.',
      values: 'Honesty, showing up, family first but not family only, kindness to yourself',
      personality: 'Warm, self-ironic, a bit chaotic, stubborn in a good way',
      style: 'Talks like a friend over coffee. Short sentences. Jokes about herself, never about others.',
    },
    audience: {
      ideal: 'Women and moms 28–42 who used to be active and want to feel like themselves again',
      age: '28–42', gender: 'Mostly women', location: 'Romania and Europe, English-speaking',
      interests: 'Running, home workouts, family travel, parenting without perfection',
      problems: 'No time for themselves, guilt when they do take time, comparing themselves to fitness influencers, low energy',
      aspirations: 'Feel strong, have an hour that is theirs, be an example for their kids',
      follow: 'Honest, funny posts that make them feel less alone, and small wins they can copy',
      community: 'A group of women who cheer each other on for showing up, not for being perfect',
    },
    objectives: {
      followerTarget: 50000, followerDate: '2028-12-31', incomeTarget: 8000, incomeDate: '2028-12-31',
      monetisation: 'Sponsored posts and long-term ambassador deals, later a small training plan for moms',
      partners: 'MyProtein, Nike, travel agencies, kids\u2019 playgrounds, family-oriented brands',
      industries: 'Sportswear, nutrition, family travel, kids activities',
      other: 'Build a personal brand that generates income through Instagram within two years.',
    },
    extra: 'I post mostly in the early morning or late evening. My husband sometimes films. I can do 3–4 posts a week realistically.',
  };

  return { FONTS, FONT_CATS, fontLabel, fontByValue, fontAvailable, availableFonts, PAIRINGS, PALETTES, TREATMENTS, pairing, palette, treatment, compose, FORMATS, format, EXPORT_SIZES, DEFAULT_DS, TEMPLATES, template, STRATEGY_SECTIONS, scene, sceneImage, sceneBlob, SAMPLE_SET, SAMPLE_STORY, DEMO };
})();
