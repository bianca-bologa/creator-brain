/* Procedural sample photos for previews (prototype/js/data.js scene()): no network, no real people.
   Each scene is drawn once at 1080x1350 and cached as a canvas. Browser-only. */

export const SCENES = ['alarm', 'pool', 'water', 'towel', 'sunrise'] as const;
export type Scene = (typeof SCENES)[number];

function mulberry(seed: number) {
  let a = seed;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }

export function drawScene(kind: Scene, w = 1080, h = 1350): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return c;
  const lin = (stops: [number, string][], x0 = 0, y0 = 0, x1 = 0, y1 = h) => { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; };
  const rnd = mulberry(kind.length * 977);
  if (kind === 'alarm') {
    g.fillStyle = lin([[0, '#0d1220'], [1, '#1b2338']]); g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,140,200,0.08)'; for (let i = 0; i < 6; i++) g.fillRect(0, h * 0.62 + i * 40, w, 18);
    g.fillStyle = '#2a3350'; roundRect(g, w * 0.18, h * 0.66, w * 0.64, h * 0.2, 40); g.fill();
    const rg = g.createRadialGradient(w * 0.5, h * 0.6, 10, w * 0.5, h * 0.6, 380); rg.addColorStop(0, 'rgba(160,200,255,0.55)'); rg.addColorStop(1, 'rgba(160,200,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0a0d16'; roundRect(g, w * 0.4, h * 0.5, w * 0.2, h * 0.2, 26); g.fill();
    g.fillStyle = '#bcd4ff'; g.font = `600 ${w * 0.055}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.fillText('5:45', w * 0.5, h * 0.6);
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
  } else {
    g.fillStyle = lin([[0, '#fde7c8'], [0.55, '#fbc79a'], [0.56, '#a8d8e8'], [1, '#e8f4f6']]); g.fillRect(0, 0, w, h);
    const sg = g.createRadialGradient(w * 0.5, h * 0.55, 10, w * 0.5, h * 0.55, w * 0.35); sg.addColorStop(0, 'rgba(255,255,240,1)'); sg.addColorStop(1, 'rgba(255,230,190,0)');
    g.fillStyle = sg; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 40; i++) g.fillRect(rnd() * w, h * 0.57 + rnd() * h * 0.4, 40 + rnd() * 120, 3);
    g.fillStyle = '#3b4a52'; g.beginPath(); g.ellipse(w * 0.3, h * 0.78, w * 0.05, h * 0.11, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(w * 0.3, h * 0.65, w * 0.035, w * 0.035, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(w * 0.4, h * 0.82, w * 0.035, h * 0.07, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(w * 0.4, h * 0.73, w * 0.025, w * 0.025, 0, 0, 7); g.fill();
  }
  return c;
}

const cache = new Map<Scene, HTMLCanvasElement>();
/** A cached sample photo. */
export function sceneImage(kind: Scene): HTMLCanvasElement {
  let c = cache.get(kind);
  if (!c) { c = drawScene(kind); cache.set(kind, c); }
  return c;
}
