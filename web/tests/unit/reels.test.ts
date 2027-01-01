import { describe, expect, it } from 'vitest';
import { audienceHint, copyTextOf, sortItems } from '@/lib/reels';
import { ReelCreate, ReelGenerate, ReelItemPatch, ReelPatch } from '@/server/validation/reels';

describe('reel helpers', () => {
  it('copy: a hook copies its on-screen text, a description the caption with CTA and hashtags', () => {
    expect(copyTextOf({ kind: 'hook', text: ' Apa rece ', cta: '', hashtags: '' })).toBe('Apa rece');
    expect(copyTextOf({ kind: 'description', text: 'Text', cta: 'Salveaza', hashtags: '#a #b' })).toBe('Text\n\nSalveaza\n\n#a #b');
    expect(copyTextOf({ kind: 'description', text: 'Text', cta: '', hashtags: '' })).toBe('Text');
  });
  it('sorts saved items first, then by position', () => {
    const s = sortItems([{ id: 'a', saved: false, position: 0 }, { id: 'b', saved: true, position: 2 }, { id: 'c', saved: true, position: 1 }, { id: 'd', saved: false, position: 3 }]);
    expect(s.map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
  });
  it('prefills the audience from the project when known', () => {
    expect(audienceHint({ ideal: ' Mame   ocupate ' })).toBe('Mame ocupate');
    expect(audienceHint({ age: '28-42', location: 'Cluj' })).toBe('28-42, Cluj');
    expect(audienceHint(null)).toBe('');
    expect(audienceHint(['x'])).toBe('');
  });
});

describe('reel validators', () => {
  it('require a topic, know tones and goals, strip control characters and refuse unknown fields', () => {
    expect(ReelCreate.parse({ topic: ' Inot\u0000 ', tones: ['funny', 'funny'] })).toEqual({ topic: 'Inot', videoNotes: '', audience: '', tones: ['funny'], toneNote: '', goal: 'none' });
    expect(ReelCreate.safeParse({ topic: '  ' }).success).toBe(false);
    expect(ReelCreate.safeParse({ topic: 'x', tones: ['evil'] }).success).toBe(false);
    expect(ReelCreate.safeParse({ topic: 'x', goal: 'spam' }).success).toBe(false);
    expect(ReelCreate.safeParse({ topic: 'x', lang: 'de' }).success).toBe(false);
    expect(ReelCreate.safeParse({ topic: 'x'.repeat(301) }).success).toBe(false);
    expect(ReelPatch.parse({ goal: 'buy' })).toEqual({ goal: 'buy' });
    expect(ReelPatch.safeParse({ projectId: 'x' }).success).toBe(false);
  });
  it('item edits: something to change, no empty text, no extra fields', () => {
    expect(ReelItemPatch.safeParse({}).success).toBe(false);
    expect(ReelItemPatch.safeParse({ text: ' ' }).success).toBe(false);
    expect(ReelItemPatch.safeParse({ saved: true, source: 'ai' }).success).toBe(false);
    expect(ReelItemPatch.parse({ saved: true })).toEqual({ saved: true });
    expect(ReelGenerate.safeParse({ kind: 'hooks' }).success).toBe(true);
    expect(ReelGenerate.safeParse({ kind: 'hooks', reelItemId: 'x' }).success).toBe(false);
  });
});
