/* Which library fonts this device can use. Bundled fonts always can. A device font must be installed and must draw
   the Romanian letters itself: if "Ș ș Ț ț Ă ă" measure differently with a monospace and a serif fallback behind it,
   at least one came from the fallback, so the font is hidden. Browser-only. */
import { FONTS, type FontDef } from '@/lib/looks/fonts';

const cache = new Map<string, boolean>();
let probe: CanvasRenderingContext2D | null | undefined;

export function fontAvailable(f: Pick<FontDef, 'name' | 'bundled'>): boolean {
  if (f.bundled) return true;
  const hit = cache.get(f.name);
  if (hit !== undefined) return hit;
  if (typeof document === 'undefined') return false;
  if (probe === undefined) probe = document.createElement('canvas').getContext('2d');
  const c = probe;
  if (!c) return false;
  const t = 'AaBbGgQq 0123 WwMm@';
  const installed = ['monospace', 'serif'].some((g) => {
    c.font = `48px ${g}`; const a = c.measureText(t).width;
    c.font = `48px "${f.name}", ${g}`; return c.measureText(t).width !== a;
  });
  const romanian = installed && ['Ș', 'ș', 'Ț', 'ț', 'Ă', 'ă'].every((ch) => {
    const ws = ['monospace', 'serif'].map((g) => { c.font = `48px "${f.name}", ${g}`; return c.measureText(ch).width; });
    return ws[0] === ws[1];
  });
  const ok = installed && romanian;
  cache.set(f.name, ok);
  return ok;
}

export const availableFonts = () => FONTS.filter(fontAvailable);
