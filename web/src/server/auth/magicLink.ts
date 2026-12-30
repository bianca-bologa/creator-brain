/* Sending the magic link, separated from the server action so it can be unit-tested with a mocked Supabase client.
   Not-allowed addresses get the same neutral "check your email" answer as allowed ones and no email is sent, so the
   form does not reveal who has access. Users are never created here (shouldCreateUser: false): the owner is created
   in the Supabase dashboard, and sign-ups are disabled there. */
import { z } from 'zod';
import { isEmailAllowed } from './allowlist';

export const EmailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());

export type MagicLinkResult =
  | { ok: true; email: string }
  | { ok: false; error: 'email' | 'rate' | 'generic' | 'config' };

type OtpClient = {
  auth: { signInWithOtp: (c: { email: string; options: { emailRedirectTo: string; shouldCreateUser: boolean } }) => Promise<{ error: { status?: number; code?: string } | null }> };
};

export async function sendMagicLink(opts: { email: unknown; allowlist: string; redirectTo: string; client: () => Promise<OtpClient> }): Promise<MagicLinkResult> {
  const parsed = EmailInput.safeParse(opts.email);
  if (!parsed.success) return { ok: false, error: 'email' };
  const email = parsed.data;
  if (!isEmailAllowed(email, opts.allowlist)) return { ok: true, email };
  let client: OtpClient;
  try { client = await opts.client(); } catch { return { ok: false, error: 'config' }; }
  const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: opts.redirectTo, shouldCreateUser: false } });
  if (!error) return { ok: true, email };
  console.warn('[auth] magic link not sent:', error.code ?? error.status ?? 'unknown');
  if (error.status === 429 || error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') return { ok: false, error: 'rate' };
  /* A missing user (sign-ups disabled) looks like success, so the answer stays neutral. */
  if (error.code === 'otp_disabled' || error.code === 'signup_disabled' || error.status === 422) return { ok: true, email };
  return { ok: false, error: 'generic' };
}

/** Only same-site relative paths, so ?next= cannot redirect off-site. */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || /[\r\n]/.test(next)) return '/';
  if (next.startsWith('/login') || next.startsWith('/auth/')) return '/';
  return next.slice(0, 512);
}
