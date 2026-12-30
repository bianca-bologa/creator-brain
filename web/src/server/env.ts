/* Server environment, read lazily so `next build` works without real credentials.
   Only NEXT_PUBLIC_* values may ever reach the browser; everything here is read on the server. */
import 'server-only';
import { z } from 'zod';

const PublicEnv = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  /* Supabase's current name is the "publishable" key (sb_publishable_…); older projects call it the anon key. */
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

export class ConfigError extends Error {
  constructor(message: string) { super(message); this.name = 'ConfigError'; }
}

export function supabaseEnv() {
  const parsed = PublicEnv.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) throw new ConfigError('Supabase URL or publishable key is missing or invalid');
  return { url: parsed.data.NEXT_PUBLIC_SUPABASE_URL, key: parsed.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
}

/** The Supabase origin, for the Content-Security-Policy. Null when not configured. */
export function supabaseOrigin(): string | null {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').origin; } catch { return null; }
}

export const allowedEmailsRaw = () => process.env.ALLOWED_EMAILS ?? '';

/** AI_MODE is shown in the UI only; the worker decides how jobs actually run. */
export const aiMode = (): 'mock' | 'claude' => (process.env.AI_MODE === 'claude' ? 'claude' : 'mock');

/** Absolute site URL for magic-link redirects. Required in production; falls back to the request origin in dev. */
export function siteUrl(requestOrigin?: string): string {
  const v = process.env.NEXT_PUBLIC_SITE_URL;
  if (v) {
    try { return new URL(v).origin; } catch { throw new ConfigError('NEXT_PUBLIC_SITE_URL is not a valid URL'); }
  }
  if (process.env.NODE_ENV === 'production' || !requestOrigin) throw new ConfigError('NEXT_PUBLIC_SITE_URL is not set');
  return requestOrigin;
}
