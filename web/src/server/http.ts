/* JSON helpers for /api/v1 route handlers (the API a future native app will call). Errors are mapped to stable codes;
   internal messages are logged without user data and never returned. */
import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AuthError } from './auth/session';
import { ConfigError } from './env';
import { RepoError } from './repositories/errors';
import { fieldErrors } from './validation/common';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export function apiError(e: unknown) {
  if (e instanceof AuthError) return json({ error: e.code }, e.code === 'forbidden' ? 403 : 401);
  if (e instanceof ZodError) return json({ error: 'invalid_input', fields: fieldErrors(e) }, 400);
  if (e instanceof RepoError) {
    const status = { not_found: 404, conflict: 409, limit: 429, db: 500 }[e.code];
    if (e.code === 'db') console.error('[api] database error');
    return json({ error: e.code }, status);
  }
  if (e instanceof SyntaxError) return json({ error: 'invalid_json' }, 400);
  if (e instanceof ConfigError) { console.error('[api] configuration error:', e.message); return json({ error: 'not_configured' }, 503); }
  console.error('[api] unexpected error', e instanceof Error ? e.name : typeof e);
  return json({ error: 'internal' }, 500);
}

/** Reads a JSON body of at most `max` bytes. */
export async function readJson(request: Request, max = 64 * 1024): Promise<unknown> {
  const text = await request.text();
  if (text.length > max) throw new RepoError('limit');
  return JSON.parse(text);
}
