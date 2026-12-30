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

const NEXT_BASE = 'https://x.invalid';

/**
 * Only same-site relative paths, so ?next= cannot redirect off-site. Control characters (TAB, CR, LF and the rest,
 * which URL parsing strips) and backslashes (which it treats as "/") are refused outright; what is left is resolved
 * against a fixed base and kept only when the origin did not change. The normalised path is returned, and it must not
 * start with "//" (a protocol-relative URL), which normalisation can produce from "/.//evil".
 */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || next.length > 512 || !next.startsWith('/') || /[\x00-\x1f\x7f\\]/.test(next)) return '/';
  let u: URL;
  try { u = new URL(next, NEXT_BASE); } catch { return '/'; }
  if (u.origin !== NEXT_BASE) return '/';
  const out = `${u.pathname}${u.search}${u.hash}`;
  if (!out.startsWith('/') || out.startsWith('//')) return '/';
  if (u.pathname === '/login' || u.pathname.startsWith('/login/') || u.pathname.startsWith('/auth/')) return '/';
  return out;
}
