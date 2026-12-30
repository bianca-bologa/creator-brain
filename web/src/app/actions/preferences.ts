'use server';
/* Preference actions. Anyone may call them (they only set the caller's own cookies), so they validate strictly. */
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { LOCALE_COOKIE, isLocale } from '@/i18n/config';
import { PREF_COOKIE_OPTIONS, PROJECT_COOKIE, THEME_COOKIE, isTheme } from '@/lib/preferences';
import { Uuid } from '@/server/validation/common';

export async function setLanguage(lang: string) {
  if (!isLocale(lang)) return;
  (await cookies()).set(LOCALE_COOKIE, lang, PREF_COOKIE_OPTIONS);
  revalidatePath('/', 'layout');
}

export async function setTheme(theme: string) {
  if (!isTheme(theme)) return;
  (await cookies()).set(THEME_COOKIE, theme, PREF_COOKIE_OPTIONS);
}

export async function setActiveProject(projectId: string) {
  if (!Uuid.safeParse(projectId).success) return;
  (await cookies()).set(PROJECT_COOKIE, projectId, PREF_COOKIE_OPTIONS);
  revalidatePath('/', 'layout');
}
