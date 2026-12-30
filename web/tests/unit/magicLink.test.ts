import { describe, expect, it, vi } from 'vitest';
import { safeNext, sendMagicLink } from '@/server/auth/magicLink';

const ALLOW = 'owner@example.com';
const client = (error: { status?: number; code?: string } | null = null) => {
  const signInWithOtp = vi.fn().mockResolvedValue({ error });
  return { signInWithOtp, factory: async () => ({ auth: { signInWithOtp } }) };
};

describe('sendMagicLink', () => {
  it('rejects invalid addresses without calling Supabase', async () => {
    const c = client();
    expect(await sendMagicLink({ email: 'not-an-email', allowlist: ALLOW, redirectTo: 'https://app/auth/callback', client: c.factory })).toEqual({ ok: false, error: 'email' });
    expect(await sendMagicLink({ email: 42, allowlist: ALLOW, redirectTo: 'x', client: c.factory })).toEqual({ ok: false, error: 'email' });
    expect(c.signInWithOtp).not.toHaveBeenCalled();
  });
  it('answers neutrally for addresses not on the allowlist and sends nothing', async () => {
    const c = client();
    expect(await sendMagicLink({ email: 'stranger@example.com', allowlist: ALLOW, redirectTo: 'x', client: c.factory })).toEqual({ ok: true, email: 'stranger@example.com' });
    expect(c.signInWithOtp).not.toHaveBeenCalled();
  });
  it('sends to allowed addresses, never creating users', async () => {
    const c = client();
    const r = await sendMagicLink({ email: ' Owner@Example.com ', allowlist: ALLOW, redirectTo: 'https://app/auth/callback', client: c.factory });
    expect(r).toEqual({ ok: true, email: 'owner@example.com' });
    expect(c.signInWithOtp).toHaveBeenCalledWith({ email: 'owner@example.com', options: { emailRedirectTo: 'https://app/auth/callback', shouldCreateUser: false } });
  });
  it('maps rate limits and failures to friendly codes', async () => {
    expect(await sendMagicLink({ email: ALLOW, allowlist: ALLOW, redirectTo: 'x', client: client({ status: 429, code: 'over_email_send_rate_limit' }).factory })).toEqual({ ok: false, error: 'rate' });
    expect(await sendMagicLink({ email: ALLOW, allowlist: ALLOW, redirectTo: 'x', client: client({ status: 500 }).factory })).toEqual({ ok: false, error: 'generic' });
    expect(await sendMagicLink({ email: ALLOW, allowlist: ALLOW, redirectTo: 'x', client: async () => { throw new Error('no env'); } })).toEqual({ ok: false, error: 'config' });
  });
});

describe('safeNext', () => {
  it('keeps same-site paths and refuses everything else', () => {
    expect(safeNext('/settings')).toBe('/settings');
    expect(safeNext('/projects/new?x=1')).toBe('/projects/new?x=1');
    for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/login', '/auth/callback', '/a\r\nSet-Cookie: x', null, 5]) expect(safeNext(bad)).toBe('/');
  });

  it('refuses control characters and backslashes, which URL parsing strips or turns into "/"', () => {
    /* new URL('/\t/evil.com', base) is https://evil.com/: the TAB is removed and "//" makes it protocol-relative. */
    for (const bad of ['/\t/evil.com', '\t//evil.com', '/\x00/evil.com', '/\x7f/evil.com', '/\\evil', '/a\\b', '///evil', '/.//evil.com', '/\n/evil.com', 'https://evil', ' /x', '/' + 'a'.repeat(600)]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBe('/');
    }
  });

  it('keeps encoded characters encoded, so the result stays on this site', () => {
    const r = safeNext('/%09/evil.com');
    expect(r).toBe('/%09/evil.com');
    expect(new URL(r, 'https://app.example').origin).toBe('https://app.example');
    expect(safeNext('/ok?x=1#y')).toBe('/ok?x=1#y');
    expect(safeNext('/a/../settings')).toBe('/settings');
    expect(safeNext('/a/../login')).toBe('/');
  });
});

