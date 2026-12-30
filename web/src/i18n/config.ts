/* Language list and cookie names, safe for both server and client code. */
export const LOCALES = ['ro', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ro';
export const LOCALE_COOKIE = 'cb-lang';
export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

/* Each language is named in its own language. Intl locales: dates as "30 decembrie 2026", weeks from Monday. */
export const LOCALE_META: Record<Locale, { name: string; intl: string }> = {
  ro: { name: 'Romana', intl: 'ro-RO' },
  en: { name: 'English', intl: 'en-GB' },
};
