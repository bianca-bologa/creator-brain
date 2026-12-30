'use server';
import { headers } from 'next/headers';
import { allowedEmailsRaw, siteUrl } from '@/server/env';
import { safeNext, sendMagicLink, type MagicLinkResult } from '@/server/auth/magicLink';
import { createSupabaseServerClient } from '@/server/supabase/server';

export type LoginState = MagicLinkResult | null;

export async function requestMagicLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  let base: string;
  try {
    const h = await headers();
    const host = h.get('host');
    base = siteUrl(host ? `${h.get('x-forwarded-proto') ?? 'http'}://${host}` : undefined);
  } catch {
    return { ok: false, error: 'config' };
  }
  const next = safeNext(form.get('next'));
  /* Always has a query string, so the email template can append &token_hash=… to {{ .RedirectTo }}. */
  const redirectTo = `${base}/auth/callback?next=${encodeURIComponent(next)}`;
  return sendMagicLink({ email: form.get('email'), allowlist: allowedEmailsRaw(), redirectTo, client: createSupabaseServerClient });
}
