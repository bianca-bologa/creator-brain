/* Romanian is written without diacritics (product decision): a not ă/â, i not î, s not ș/ş, t not ț/ţ.
   Used by the i18n checker and, as a safety net, on every AI result written in Romanian. Text the user types is
   never passed through this. */

export const RO_DIACRITICS = /[ăâîșşțţĂÂÎȘŞȚŢ]/;
const RO_DIACRITICS_G = /[ăâîșşțţĂÂÎȘŞȚŢ]/g;
const MAP: Record<string, string> = {
  'ă': 'a', 'â': 'a', 'î': 'i', 'ș': 's', 'ş': 's', 'ț': 't', 'ţ': 't',
  'Ă': 'A', 'Â': 'A', 'Î': 'I', 'Ș': 'S', 'Ş': 'S', 'Ț': 'T', 'Ţ': 'T',
};

export const hasRoDiacritics = (s: string): boolean => RO_DIACRITICS.test(s);

export const stripRoDiacritics = (s: string): string => s.replace(RO_DIACRITICS_G, (c) => MAP[c] ?? c);

/** Returns a copy with every string (values, not keys) stripped of Romanian diacritics. */
export function stripRoDiacriticsDeep<T>(value: T): T {
  if (typeof value === 'string') return stripRoDiacritics(value) as T;
  if (Array.isArray(value)) return value.map((v) => stripRoDiacriticsDeep(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = stripRoDiacriticsDeep(v);
    return out as T;
  }
  return value;
}
