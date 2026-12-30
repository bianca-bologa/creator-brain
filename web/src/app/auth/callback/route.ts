/* Where the magic link lands. Two link styles are accepted:
   - ?token_hash=…&type=email (recommended email template, see web/README.md): works even when the link opens in a
     different browser than the one that asked for it, which is common on phones;
   - ?code=… (Supabase's default template, PKCE): works only in the same browser.
   After sign-in the email is checked against ALLOWED_EMAILS again; others are signed out at once. */
import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed } from '@/server/auth/allowlist';
import { safeNext } from '@/server/auth/magicLink';
import { allowedEmailsRaw } from '@/server/env';
import { createSupabaseServerClient } from '@/server/supabase/server';

const OTP_TYPES: EmailOtpType[] = ['email', 'magiclink', 'invite', 'signup'];
const TOKEN = /^[A-Za-z0-9_-]{6,512}$/;

const to = (request: NextRequest, path: string) => {
  const res = NextResponse.redirect(new URL(path, request.url), 303);
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
};

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const next = safeNext(p.get('next'));
  const tokenHash = p.get('token_hash');
  const type = p.get('type') as EmailOtpType | null;
  const code = p.get('code');

  let supabase;
  try { supabase = await createSupabaseServerClient(); } catch { return to(request, '/login?error=config'); }

  let ok = false;
  if (tokenHash && type && TOKEN.test(tokenHash) && OTP_TYPES.includes(type)) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  } else if (code && TOKEN.test(code)) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  }
  if (!ok) return to(request, '/login?error=link');

  const { data } = await supabase.auth.getUser();
  if (!isEmailAllowed(data.user?.email, allowedEmailsRaw())) {
    await supabase.auth.signOut({ scope: 'local' });
    return to(request, '/login?error=not_allowed');
  }
  return to(request, next);
}
