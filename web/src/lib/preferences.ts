/* Browser preferences kept in cookies so Server Components render the right language and theme on the first byte.
   Not secret, not authorisation: the project cookie is only a hint and is always checked against the user's projects. */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = 'cb-theme';
export const PROJECT_COOKIE = 'cb-project';
export const isTheme = (v: unknown): v is Theme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);
export const PREF_COOKIE_OPTIONS = { path: '/', sameSite: 'lax' as const, maxAge: 60 * 60 * 24 * 400, httpOnly: false };
