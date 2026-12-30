/* The look style schema: strict for writes (LookStyleSchema), lenient for reads (parseStyle: valid fields are kept,
   anything else falls back to the default, so a look saved by an older version still opens). Server and tests only;
   client components use the types and constants in ./style. */
import { z } from 'zod';
import { FONT_VALUES } from './fonts';
import { ALIGNS, DEFAULT_STYLE, HIGHLIGHTS, POSITIONS, RANGES, TEXT_BGS, type LookStyle, type RangeKey, type StyleKey } from './style';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((s) => s.toLowerCase());
const num = (k: RangeKey) => z.number().finite().min(RANGES[k].min).max(RANGES[k].max);
const weight = z.number().int().min(100).max(900).refine((n) => n % 100 === 0);

export const LookStyleSchema = z.object({
  fontPrimary: z.enum(FONT_VALUES),
  fontSecondary: z.enum(FONT_VALUES),
  headWeight: weight,
  headStyle: z.enum(['normal', 'italic']),
  headSize: num('headSize'),
  bodyWeight: weight,
  bodySize: num('bodySize'),
  lineHeight: num('lineHeight'),
  letterSpacing: num('letterSpacing'),
  uppercase: z.boolean(),
  colorText: hex,
  colorSecondary: hex,
  colorAccent: hex,
  highlightStyle: z.enum(HIGHLIGHTS),
  highlightColor: hex,
  highlightTextColor: hex,
  textBg: z.enum(TEXT_BGS),
  bgColor: hex,
  bgOpacity: num('bgOpacity'),
  padding: num('padding'),
  radius: num('radius'),
  shadow: num('shadow'),
  position: z.enum(POSITIONS),
  align: z.enum(ALIGNS),
  margin: num('margin'),
  gap: num('gap'),
  border: z.boolean(),
  legibility: z.boolean(),
}).strict();

/* The schema and the hand-written type must describe the same object. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _same: Same<z.infer<typeof LookStyleSchema>, LookStyle> = true;
void _same;

const SHAPE = LookStyleSchema.shape;

/** Reads a stored style field by field: valid values are kept, anything else falls back to the default. */
export function parseStyle(v: unknown): LookStyle {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...DEFAULT_STYLE };
  for (const k of Object.keys(SHAPE) as StyleKey[]) {
    if (!(k in src)) continue;
    const r = SHAPE[k].safeParse(src[k]);
    if (r.success) out[k] = r.data;
  }
  return out as LookStyle;
}

