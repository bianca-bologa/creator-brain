import { describe, expect, it } from 'vitest';
import { GenerateResult, INPUT_SCHEMAS, JOB_KINDS, RESULT_SCHEMAS, resultJsonSchema, stripRoDiacritics, stripRoDiacriticsDeep } from '@/shared/ai';

describe('shared AI contract', () => {
  it('has an input and a result schema for every job kind', () => {
    for (const k of JOB_KINDS) { expect(INPUT_SCHEMAS[k]).toBeDefined(); expect(RESULT_SCHEMAS[k]).toBeDefined(); }
  });
  it('produces strict JSON Schema for the model (no extra properties, all fields required)', () => {
    for (const k of JOB_KINDS) {
      const s = resultJsonSchema(k) as { type: string; additionalProperties: boolean; required: string[]; $schema?: string };
      expect(s.type).toBe('object');
      expect(s.additionalProperties).toBe(false);
      expect(s.required.length).toBeGreaterThan(0);
      expect(s.$schema).toBeUndefined();
    }
    const strat = resultJsonSchema('strategy') as { properties: { sections: { required: string[] } } };
    expect(strat.properties.sections.required).toHaveLength(14);
  });
  it('rejects results that break the contract', () => {
    expect(GenerateResult.safeParse({ hooks: [], slides: [], captions: [], ctas: [], hashtags: [], keywords: [] }).success).toBe(false);
  });
});

describe('diacritics stripping', () => {
  it('maps every Romanian diacritic, both comma and cedilla forms', () => {
    expect(stripRoDiacritics('ăâîșşțţ ĂÂÎȘŞȚŢ')).toBe('aaisstt AAISSTT');
    expect(stripRoDiacritics('Înot la bazin, sâmbătă, ți-am zis')).toBe('Inot la bazin, sambata, ti-am zis');
  });
  it('leaves other text alone and walks nested values, not keys', () => {
    expect(stripRoDiacritics('café naïve 😀')).toBe('café naïve 😀');
    expect(stripRoDiacriticsDeep({ 'ț': ['ș', { a: 'ă', n: 3, b: true, z: null }] })).toEqual({ 'ț': ['s', { a: 'a', n: 3, b: true, z: null }] });
  });
});
