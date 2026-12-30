/* Server-side authorisation, in addition to the proxy and to RLS: every page, action and route handler that touches
   data calls one of these. The user is verified with Supabase Auth (getUser), and the email must be on the allowlist. */
import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { allowedEmailsRaw } from '../env';
import { createSupabaseServerClient, createSupabaseTokenClient } from '../supabase/server';
import { isEmailAllowed } from './allowlist';

export type SessionUser = { id: string; email: string };
export type AuthedContext = { db: SupabaseClient<Database>; user: SessionUser };

export class AuthError extends Error {
  constructor(public readonly code: 'unauthenticated' | 'forbidden') { super(code); this.name = 'AuthError'; }
}

async function verify(db: SupabaseClient<Database>, token?: string): Promise<AuthedContext> {
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new AuthError('unauthenticated');
  const email = data.user.email ?? '';
  if (!isEmailAllowed(email, allowedEmailsRaw())) throw new AuthError('forbidden');
  return { db, user: { id: data.user.id, email } };
}

/** Cookie session, verified once per request. Throws AuthError. */
export const getAuthedContext = cache(async (): Promise<AuthedContext> => verify(await createSupabaseServerClient()));

/** For pages and server actions: redirects to /login when there is no allowed session. */
export async function requireUser(): Promise<AuthedContext> {
  try {
    return await getAuthedContext();
  } catch (e) {
    if (e instanceof AuthError) redirect(e.code === 'forbidden' ? '/login?error=not_allowed' : '/login');
    throw e;
  }
}

/** For /api/v1 route handlers: a Bearer token (native app) or the cookie session (web). Throws AuthError. */
export async function requireApiUser(request: Request): Promise<AuthedContext> {
  const header = request.headers.get('authorization') ?? '';
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})$/.exec(header);
  if (m?.[1]) return verify(createSupabaseTokenClient(m[1]), m[1]);
  /* Cookie-authenticated writes must come from this site (CSRF defence on top of SameSite=Lax cookies). */
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !sameOrigin(request)) throw new AuthError('forbidden');
  return getAuthedContext();
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}
