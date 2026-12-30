import { describe, expect, it } from 'vitest';
import { isEmailAllowed, parseAllowlist } from '@/server/auth/allowlist';

describe('allowlist', () => {
  it('parses commas, spaces and case, dropping junk', () => {
    expect([...parseAllowlist(' Owner@Example.com, second@example.org ;bad-entry,,')]).toEqual(['owner@example.com', 'second@example.org']);
  });
  it('fails closed when empty or missing', () => {
    expect(isEmailAllowed('owner@example.com', '')).toBe(false);
    expect(isEmailAllowed('owner@example.com', undefined)).toBe(false);
    expect(isEmailAllowed('owner@example.com', '   ,  ')).toBe(false);
  });
  it('matches case-insensitively and trims', () => {
    expect(isEmailAllowed('  OWNER@example.COM ', 'owner@example.com')).toBe(true);
  });
  it('rejects look-alikes, partial matches and empty input', () => {
    const list = 'owner@example.com';
    expect(isEmailAllowed('owner@example.com.evil.io', list)).toBe(false);
    expect(isEmailAllowed('xowner@example.com', list)).toBe(false);
    expect(isEmailAllowed('owner@example.co', list)).toBe(false);
    expect(isEmailAllowed(null, list)).toBe(false);
    expect(isEmailAllowed('', list)).toBe(false);
    expect(isEmailAllowed('owner@example.com,other@x.io', 'owner@example.com,other@x.io')).toBe(false);
  });
});
