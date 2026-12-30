/* Translation helpers. Pure functions: usable in Server Components, client components and tests.
   t(locale, key, params) returns plain text; React escapes it when rendered. */
import { DEFAULT_LOCALE, LOCALE_META, type Locale } from './config';
import { en, type MessageKey } from './messages/en';
import { ro } from './messages/ro';
import type { Dictionary, Message, Plural } from './types';
import { stripRoDiacritics } from '@/shared/ai/diacritics';

export const DICTIONARIES: Record<Locale, Dictionary> = { ro, en };
export type { MessageKey };
export type Params = Record<string, string | number>;

const rules = new Map<string, Intl.PluralRules>();
const pluralRules = (locale: Locale) => {
  const intl = LOCALE_META[locale].intl;
  let r = rules.get(intl);
  if (!r) { r = new Intl.PluralRules(intl); rules.set(intl, r); }
  return r;
};
const isPlural = (m: Message): m is Plural => typeof m === 'object' && m !== null && 'other' in m;

export function formatNumber(locale: Locale, n: number, opts?: Intl.NumberFormatOptions) {
  return n.toLocaleString(LOCALE_META[locale].intl, opts);
}

/** Romanian dates without diacritics ("marti", not "marți"). */
export function formatDate(locale: Locale, d: Date | string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) {
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '';
  const s = date.toLocaleDateString(LOCALE_META[locale].intl, opts);
  return locale === 'ro' ? stripRoDiacritics(s) : s;
}

export function t(locale: Locale, key: MessageKey, params?: Params): string {
  let m: Message | undefined = DICTIONARIES[locale][key] ?? DICTIONARIES.en[key];
  if (m === undefined) return key;
  if (isPlural(m)) {
    const n = Number(params?.n ?? 0);
    const form = pluralRules(locale).select(n) as keyof Plural;
    m = m[form] ?? m.other;
  }
  if (!params) return m;
  return m.replace(/\{(\w+)\}/g, (whole, k: string) => {
    if (!(k in params)) return whole;
    const v = params[k];
    return k === 'n' && typeof v === 'number' ? formatNumber(locale, v) : String(v);
  });
}

/** Binds a locale: const L = translator('ro'); L('nav.settings'). */
export const translator = (locale: Locale = DEFAULT_LOCALE) => (key: MessageKey, params?: Params) => t(locale, key, params);
export type Translator = ReturnType<typeof translator>;

export function timeAgo(locale: Locale, from: Date | string, now = new Date()) {
  const ms = now.getTime() - new Date(from).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return t(locale, 'time.justNow');
  if (min < 60) return t(locale, 'time.minutes', { n: min });
  return t(locale, 'time.hours', { n: Math.floor(min / 60) });
}
