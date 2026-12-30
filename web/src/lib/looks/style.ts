/* A look's style: the full resolved set of values the renderer draws with (fonts, weights, sizes, colours, highlight,
   text background, shadow, position, margins). Stored in looks.style. Pure and client-safe.
   No zod here: this module is in the client bundle (zod's eval probe would trip the production CSP). The schema and
   the lenient reader are in ./schema, used on the server. */
import { fontValue } from './fonts';

export const POSITIONS = ['top', 'center', 'bottom'] as const;
export const ALIGNS = ['left', 'center', 'right'] as const;
export const TEXT_BGS = ['none', 'box', 'band', 'gradient'] as const;
export const HIGHLIGHTS = ['none', 'marker', 'underline', 'color'] as const;
export const HEAD_WEIGHTS = [300, 400, 500, 600, 700, 800, 900] as const;
export const BODY_WEIGHTS = [300, 400, 500, 600, 700] as const;

/** Slider ranges in the Look builder, also the limits a stored style must respect. */
export const RANGES = {
  headSize: { min: 36, max: 160, step: 1 },
  bodySize: { min: 20, max: 72, step: 1 },
  letterSpacing: { min: -2, max: 12, step: 0.5 },
  lineHeight: { min: 0.85, max: 1.5, step: 0.01 },
  bgOpacity: { min: 0, max: 1, step: 0.05 },
  radius: { min: 0, max: 60, step: 1 },
  padding: { min: 8, max: 80, step: 1 },
  shadow: { min: 0, max: 1, step: 0.05 },
  margin: { min: 32, max: 200, step: 1 },
  gap: { min: 0, max: 80, step: 1 },
} as const;
export type RangeKey = keyof typeof RANGES;

type Hex = string;
/** Every value the renderer draws with. Validated by LookStyleSchema (./schema, server side). */
export type LookStyle = {
  fontPrimary: string; fontSecondary: string;
  headWeight: number; headStyle: 'normal' | 'italic'; headSize: number;
  bodyWeight: number; bodySize: number; lineHeight: number; letterSpacing: number; uppercase: boolean;
  colorText: Hex; colorSecondary: Hex; colorAccent: Hex;
  highlightStyle: (typeof HIGHLIGHTS)[number]; highlightColor: Hex; highlightTextColor: Hex;
  textBg: (typeof TEXT_BGS)[number]; bgColor: Hex; bgOpacity: number; padding: number; radius: number;
  shadow: number; position: (typeof POSITIONS)[number]; align: (typeof ALIGNS)[number]; margin: number; gap: number;
  border: boolean; legibility: boolean;
};
export type StyleKey = keyof LookStyle;

export const DEFAULT_STYLE: LookStyle = {
  fontPrimary: fontValue('Fraunces'), fontSecondary: fontValue('Inter'),
  headWeight: 500, headStyle: 'normal', headSize: 84, bodyWeight: 400, bodySize: 38, lineHeight: 1.08, letterSpacing: 0, uppercase: false,
  colorText: '#ffffff', colorSecondary: '#f2efea', colorAccent: '#ffffff',
  highlightStyle: 'underline', highlightColor: '#f5d76e', highlightTextColor: '#111111',
  textBg: 'none', bgColor: '#111111', bgOpacity: 0.55, padding: 36, radius: 16,
  shadow: 0.3, position: 'bottom', align: 'left', margin: 84, gap: 22, border: false, legibility: true,
};

/** The parts a look was built from (ids of a pairing, palette and text style), or null once fine-tuned away. */
export type LookParts = { pairing: string | null; palette: string | null; treatment: string | null };
