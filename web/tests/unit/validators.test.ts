import { describe, expect, it } from 'vitest';
import { ProjectCreate, ProjectUpdate } from '@/server/validation/project';
import { line, paragraph } from '@/server/validation/common';

describe('text helpers', () => {
  it('trims and strips control characters', () => {
    expect(line(20).parse('  a\u0000b\nc  ')).toBe('a b c');
    expect(paragraph(50).parse(' a\nb\u0007 ')).toBe('a\nb');
    expect(line(3).safeParse('abcd').success).toBe(false);
  });
});

describe('ProjectCreate', () => {
  it('applies defaults', () => {
    expect(ProjectCreate.parse({ name: ' My IG ' })).toEqual({ name: 'My IG', creatorName: '', platform: 'instagram', lang: 'ro' });
  });
  it('rejects empty or overlong names, unknown platforms and languages', () => {
    expect(ProjectCreate.safeParse({ name: '   ' }).success).toBe(false);
    expect(ProjectCreate.safeParse({ name: 'x'.repeat(121) }).success).toBe(false);
    expect(ProjectCreate.safeParse({ name: 'x', platform: 'myspace' }).success).toBe(false);
    expect(ProjectCreate.safeParse({ name: 'x', lang: 'de' }).success).toBe(false);
  });
});

describe('ProjectUpdate', () => {
  it('accepts known questionnaire fields and coerces followers', () => {
    const v = ProjectUpdate.parse({ followers: '690', profile: { enjoy: 'alerg' }, accountUrl: 'https://instagram.com/x' });
    expect(v.followers).toBe(690);
    expect(ProjectUpdate.parse({ followers: '' }).followers).toBeNull();
  });
  it('refuses unknown keys, negative followers and non-http URLs', () => {
    expect(ProjectUpdate.safeParse({ user_id: 'x' }).success).toBe(false);
    expect(ProjectUpdate.safeParse({ profile: { hack: 'x' } }).success).toBe(false);
    expect(ProjectUpdate.safeParse({ followers: -1 }).success).toBe(false);
    expect(ProjectUpdate.safeParse({ accountUrl: 'javascript:alert(1)' }).success).toBe(false);
  });
});
