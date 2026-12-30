/* The font library for Looks (prototype/js/data.js). Every font must draw the Romanian letters ă â î ș ț (comma
   below) itself: our own Romanian copy has no diacritics, but creators type them into hooks and captions.
   Bundled fonts are self-hosted with latin and latin-ext subsets (public/fonts, @font-face in globals.css) and are
   always available. The others ship with Apple devices and are referenced by name with a bundled fallback; the
   builder hides the ones a device lacks or that cannot draw ș ț ă (src/lib/render/fontAvailability.ts).
   Didot, Copperplate, Gill Sans, Optima, Herculanum, Arial Rounded MT Bold and Chalkduster are left out on purpose:
   on macOS they lack ș/ț or ă, so a post would mix in a fallback font. Pure and client-safe. */

export const FONT_CATS = ['serif', 'display', 'sans', 'condensed', 'rounded', 'slab', 'mono', 'hand'] as const;
export type FontCat = (typeof FONT_CATS)[number];

export type FontDef = { name: string; cat: FontCat; bundled: boolean; /** CSS font-family list, stored in looks. */ value: string };

const FB = {
  serif: '"Fraunces", Georgia, serif',
  sans: '"Inter", "Helvetica Neue", Arial, sans-serif',
  round: '"Plus Jakarta Sans", "Inter", sans-serif',
  mono: '"Courier New", monospace',
  hand: '"Fraunces", cursive',
};
const fnt = (name: string, cat: FontCat, fb: string, bundled = false): FontDef => ({ name, cat, bundled, value: `"${name}", ${fb}` });

export const FONTS: readonly FontDef[] = [
  fnt('Fraunces', 'serif', 'Georgia, serif', true), fnt('New York', 'serif', FB.serif), fnt('Iowan Old Style', 'serif', FB.serif), fnt('Charter', 'serif', FB.serif),
  fnt('Hoefler Text', 'serif', FB.serif), fnt('Baskerville', 'serif', FB.serif), fnt('Big Caslon', 'serif', FB.serif), fnt('Cochin', 'serif', FB.serif),
  fnt('Palatino', 'serif', FB.serif), fnt('Athelas', 'serif', FB.serif), fnt('Georgia', 'serif', FB.serif),
  fnt('Bodoni 72', 'display', FB.serif), fnt('Trattatello', 'display', FB.serif),
  fnt('Inter', 'sans', 'Arial, sans-serif', true), fnt('Avenir Next', 'sans', FB.sans), fnt('Helvetica Neue', 'sans', FB.sans), fnt('Futura', 'sans', FB.sans),
  fnt('Seravek', 'sans', FB.sans), fnt('PT Sans', 'sans', FB.sans), fnt('Trebuchet MS', 'sans', FB.sans), fnt('Verdana', 'sans', FB.sans),
  fnt('DIN Condensed', 'condensed', FB.sans), fnt('DIN Alternate', 'condensed', FB.sans), fnt('Avenir Next Condensed', 'condensed', FB.sans),
  fnt('Impact', 'condensed', FB.sans), fnt('Arial Black', 'condensed', FB.sans), fnt('Phosphate', 'condensed', FB.sans), fnt('Arial Narrow', 'condensed', FB.sans),
  fnt('Plus Jakarta Sans', 'rounded', 'Inter, sans-serif', true), fnt('Chalkboard SE', 'rounded', FB.round),
  fnt('Rockwell', 'slab', FB.serif), fnt('Superclarendon', 'slab', FB.serif), fnt('Luminari', 'slab', FB.serif),
  fnt('American Typewriter', 'mono', FB.mono), fnt('Courier New', 'mono', 'monospace'), fnt('PT Mono', 'mono', FB.mono), fnt('Menlo', 'mono', FB.mono),
  fnt('SignPainter', 'hand', FB.hand), fnt('Bradley Hand', 'hand', FB.hand), fnt('Noteworthy', 'hand', FB.hand), fnt('Marker Felt', 'hand', FB.hand),
  fnt('Snell Roundhand', 'hand', FB.hand), fnt('Savoye LET', 'hand', FB.hand), fnt('Apple Chancery', 'hand', FB.hand), fnt('Zapfino', 'hand', FB.hand),
  fnt('Brush Script MT', 'hand', FB.hand),
];

export const FONT_VALUES = FONTS.map((f) => f.value) as [string, ...string[]];

const byName = new Map(FONTS.map((f) => [f.name, f]));
const byValue = new Map(FONTS.map((f) => [f.value, f]));

/** The stored value (CSS font-family list) of a library font. Throws for unknown names: data errors surface in tests. */
export function fontValue(name: string): string {
  const f = byName.get(name);
  if (!f) throw new Error(`unknown font ${name}`);
  return f.value;
}
export const fontByValue = (value: string): FontDef | undefined => byValue.get(value);
/** The display name: the library name, or the first family of a value from outside the library. */
export const fontName = (value: string): string => byValue.get(value)?.name ?? (String(value || '').split(',')[0] ?? '').replace(/"/g, '').trim();
