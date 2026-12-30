import { describe, expect, it } from 'vitest';
import { buildCsp } from '@/server/csp';
import { jobPhase, nextPollDelay } from '@/lib/aiJobPolling';
import { sameOrigin } from '@/server/auth/session';

describe('CSP', () => {
  it('is strict in production', () => {
    const c = buildCsp({ nonce: 'abc', dev: false, https: true, supabaseUrl: 'https://xyz.supabase.co' });
    expect(c).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(c).not.toContain('unsafe-eval');
    expect(c).not.toContain('unsafe-inline');
    expect(c).toContain("frame-ancestors 'none'");
    expect(c).toContain("object-src 'none'");
    expect(c).toContain('connect-src \'self\' https://xyz.supabase.co wss://xyz.supabase.co');
    expect(c).toContain('upgrade-insecure-requests');
  });
  it('ignores a malformed Supabase URL', () => {
    expect(buildCsp({ nonce: 'n', dev: false, https: false, supabaseUrl: 'javascript:alert(1)' })).toContain("connect-src 'self';");
  });
});

describe('AI job polling', () => {
  it('stops when finished and backs off on failures', () => {
    expect(nextPollDelay('done', 0)).toBeNull();
    expect(nextPollDelay('error', 0)).toBeNull();
    expect(nextPollDelay('running', 0)).toBe(1500);
    expect(nextPollDelay('queued', 0)).toBe(3000);
    expect(nextPollDelay(null, 10)).toBe(30000);
  });
  it('says when a queued job waits for an offline worker', () => {
    expect(jobPhase({ status: 'queued', createdAt: '' }, false)).toBe('queuedOffline');
    expect(jobPhase({ status: 'queued', createdAt: '' }, true)).toBe('queued');
    expect(jobPhase({ status: 'running', createdAt: '' }, false)).toBe('running');
  });
});

describe('sameOrigin (CSRF check for cookie-authenticated API writes)', () => {
  const req = (h: Record<string, string>) => new Request('https://app.example/api/v1/projects', { method: 'POST', headers: h });
  it('accepts same-host origins only', () => {
    expect(sameOrigin(req({ origin: 'https://app.example', host: 'app.example' }))).toBe(true);
    expect(sameOrigin(req({ origin: 'https://evil.example', host: 'app.example' }))).toBe(false);
    expect(sameOrigin(req({ host: 'app.example' }))).toBe(false);
  });
});
