/* The i18n checker: same keys in both languages, complete plural forms, matching {placeholders},
   and Romanian written without diacritics. */
import { describe, expect, it } from 'vitest';
import { DICTIONARIES, formatDate, t } from '@/i18n';
import { LOCALES } from '@/i18n/config';
import type { Message } from '@/i18n/types';
import { hasRoDiacritics } from '@/shared/ai/diacritics';

const PLURAL_FORMS: Record<string, string[]> = { en: ['one', 'other'], ro: ['one', 'few', 'other'] };
const strings = (m: Message) => (typeof m === 'string' ? [m] : Object.values(m).filter((x): x is string => typeof x === 'string'));
const placeholders = (m: Message) => [...new Set(strings(m).join(' ').match(/\{\w+\}/g) ?? [])].sort();

describe('dictionaries', () => {
  it('have the same keys in every language', () => {
    const en = Object.keys(DICTIONARIES.en).sort();
    for (const l of LOCALES) expect(Object.keys(DICTIONARIES[l]).sort()).toEqual(en);
  });

  it('have every plural form each language needs', () => {
    for (const l of LOCALES) for (const [k, v] of Object.entries(DICTIONARIES[l])) {
      if (typeof v === 'object') for (const f of PLURAL_FORMS[l] ?? []) expect(v, `${l} ${k} lacks "${f}"`).toHaveProperty(f);
    }
  });

  it('use the same placeholders in every language', () => {
    for (const [k, v] of Object.entries(DICTIONARIES.en)) expect(placeholders(DICTIONARIES.ro[k] as Message), k).toEqual(placeholders(v));
  });

  it('write Romanian without diacritics (ă â î ș ț ş ţ, any case)', () => {
    const bad = Object.entries(DICTIONARIES.ro).filter(([, v]) => strings(v).some(hasRoDiacritics)).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it('detects every diacritic form, including cedillas and capitals', () => {
    for (const c of 'ăâîșşțţĂÂÎȘŞȚŢ') expect(hasRoDiacritics(`x${c}y`), c).toBe(true);
    expect(hasRoDiacritics('Setari, Intunecata, urmaritori')).toBe(false);
  });
});

describe('t()', () => {
  it('defaults to Romanian strings and interpolates', () => {
    expect(t('ro', 'nav.settings')).toBe('Setari');
    expect(t('en', 'settings.signedInAs', { email: 'a@b.c' })).toBe('Signed in as a@b.c');
  });
  it('picks plural forms with Intl.PluralRules and formats {n}', () => {
    expect(t('ro', 'common.followers', { n: 1 })).toBe('1 urmaritor');
    expect(t('ro', 'common.followers', { n: 5 })).toBe('5 urmaritori');
    expect(t('ro', 'common.followers', { n: 20 })).toBe('20 de urmaritori');
    expect(t('ro', 'common.followers', { n: 1234 })).toBe('1.234 de urmaritori');
    expect(t('en', 'common.followers', { n: 1 })).toBe('1 follower');
    expect(t('en', 'common.followers', { n: 1234 })).toBe('1,234 followers');
  });
  it('formats Romanian dates without diacritics', () => {
    const s = formatDate('ro', '2026-03-03T12:00:00Z', { weekday: 'long', day: 'numeric', month: 'long' });
    expect(s).toMatch(/marti/);
    expect(hasRoDiacritics(s)).toBe(false);
  });
});
