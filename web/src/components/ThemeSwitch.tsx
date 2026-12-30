'use client';
/* System / Light / Dark. Applies at once on <html data-theme>, then saves the cookie so the server renders it next time. */
import { useEffect, useState, useTransition } from 'react';
import { setTheme } from '@/app/actions/preferences';
import type { Theme } from '@/lib/preferences';
import { Icon } from './Icon';

export type ThemeLabels = { label: string; system: string; light: string; dark: string; };
const ORDER: Theme[] = ['system', 'light', 'dark'];

function apply(theme: Theme) {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = theme;
}

const EVENT = 'cb-theme';

/* Several theme controls can be on screen (sidebar, sheet, top bar); a window event keeps them in step. */
export function useTheme(initial: Theme) {
  const [theme, set] = useState<Theme>(initial);
  const [, start] = useTransition();
  useEffect(() => {
    const on = (e: Event) => set((e as CustomEvent<Theme>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const change = (t: Theme) => {
    apply(t);
    window.dispatchEvent(new CustomEvent<Theme>(EVENT, { detail: t }));
    start(() => setTheme(t));
  };
  return [theme, change] as const;
}

export function ThemeSwitch({ initial, labels, name }: { initial: Theme; labels: ThemeLabels; name: string }) {
  const [theme, change] = useTheme(initial);
  return (
    <div className="theme-switch" role="radiogroup" aria-label={labels.label}>
      {ORDER.map((v) => (
        <label key={v} title={labels[v]}>
          <input type="radio" name={`theme-${name}`} value={v} checked={theme === v} onChange={() => change(v)} />
          <span><Icon name={v} /><span className="sr-only">{labels[v]}</span></span>
        </label>
      ))}
    </div>
  );
}

/** One button that cycles System -> Light -> Dark (phone top bar). cycleTemplate has {current} and {next}. */
export function ThemeCycler({ initial, names, cycleTemplate }: { initial: Theme; names: Record<Theme, string>; cycleTemplate: string }) {
  const [theme, change] = useTheme(initial);
  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length] as Theme;
  const label = cycleTemplate.replace('{current}', names[theme]).replace('{next}', names[next]);
  return (
    <button type="button" className="top-btn" aria-label={label} title={label} onClick={() => change(next)}>
      <Icon name={theme} />
    </button>
  );
}
