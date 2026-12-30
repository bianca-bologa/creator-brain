/* Runs before every page and API request (Next.js 16 "proxy", formerly middleware):
   1. a per-request CSP nonce and Content-Security-Policy,
   2. Supabase session refresh (@supabase/ssr guidance: read cookies from the request, write refreshed ones to the response),
   3. route protection: no session -> /login; signed in but not on ALLOWED_EMAILS -> signed out, /login?error=not_allowed.
   This is the first gate only: pages, actions and route handlers verify the user again (src/server/auth/session.ts),
   and Row Level Security enforces ownership in the database. */
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed } from '@/server/auth/allowlist';
import { buildCsp } from '@/server/csp';

const PUBLIC_PATHS = ['/login', '/auth/callback'];
const isPublic = (path: string) => PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + '/'));
const isApi = (path: string) => path.startsWith('/api/');

type CookieToSet = { name: string; value: string; options: Record<string, unknown> };

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === 'development', https: request.nextUrl.protocol === 'https:', supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const toSet: CookieToSet[] = [];
  const cacheHeaders: Record<string, string> = {};
  let email: string | null = null;
  let signedIn = false;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies, headers) => {
          cookies.forEach(({ name, value, options }) => { request.cookies.set(name, value); toSet.push({ name, value, options: options as Record<string, unknown> }); });
          Object.assign(cacheHeaders, headers ?? {});
        },
      },
    });
    try {
      /* getClaims verifies the JWT (locally with asymmetric signing keys, otherwise via Auth) and refreshes it if needed. */
      const { data } = await supabase.auth.getClaims();
      const claims = data?.claims;
      if (claims?.sub) {
        signedIn = true;
        email = typeof claims.email === 'string' ? claims.email : null;
      }
    } catch {
      signedIn = false;
    }
    if (signedIn && !isEmailAllowed(email, process.env.ALLOWED_EMAILS)) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      signedIn = false;
      if (isApi(path)) return finish(NextResponse.json({ error: 'forbidden' }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } }));
      if (!isPublic(path)) return finish(redirectTo(request, '/login?error=not_allowed'));
    }
  }

  function finish(res: NextResponse) {
    toSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
    Object.entries(cacheHeaders).forEach(([k, v]) => res.headers.set(k, v));
    res.headers.set('Content-Security-Policy', csp);
    return res;
  }

  if (!signedIn && !isPublic(path) && !isApi(path)) {
    const next = path === '/' ? '' : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return finish(redirectTo(request, `/login${next}`));
  }
  if (signedIn && path === '/login') return finish(redirectTo(request, '/'));

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  return finish(NextResponse.next({ request: { headers: requestHeaders } }));
}

function redirectTo(request: NextRequest, to: string) {
  const res = NextResponse.redirect(new URL(to, request.url), 307);
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|icons/|fonts/|favicon.ico|manifest.webmanifest|robots.txt).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
