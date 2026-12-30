'use client';
/* Language picker: each language named in its own language. Saves the cookie, then re-renders on the server. */
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { setLanguage } from '@/app/actions/preferences';
import { LOCALES, LOCALE_META, type Locale } from '@/i18n/config';
import { Icon } from './Icon';

export function LangSwitch({ current, label, id }: { current: Locale; label: string; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="lang-switch">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Icon name="globe" />
      <select id={id} value={current} title={label} disabled={pending} onChange={(e) => {
        const v = e.target.value;
        start(async () => { await setLanguage(v); document.documentElement.lang = v; router.refresh(); });
      }}>
        {LOCALES.map((l) => <option key={l} value={l} lang={l}>{LOCALE_META[l].name}</option>)}
      </select>
    </div>
  );
}
