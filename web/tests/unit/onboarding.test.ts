/* Onboarding rules, form mapping and the strategy document helpers (pure, client-safe modules). */
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  draftValues, foldFollowups, mergeFollowups, normaliseUrl, parseFollowups, patchFromValues, resumeStep, validateStep, valuesFromProject, type ProjectFields,
} from '@/lib/onboarding';
import { changedSections, docFromResult, normaliseShares, parseDoc, positioningLine, strategySummary } from '@/lib/strategy';
import { STRATEGY_SECTIONS } from '@/shared/ai/schemas';
import { FollowupAnswers, ProjectUpdate } from '@/server/validation/project';
import { SectionEdit, StrategyDocInput } from '@/server/validation/strategy';

const ctx = { currentFollowers: 690, today: '2026-12-30' };

describe('step rules', () => {
  it('step 1 needs a project and a creator name; followers are whole numbers; links are http(s)', () => {
    expect(validateStep(1, {}, ctx)).toEqual({ 'info.name': 'name', 'info.creator': 'creator' });
    expect(validateStep(1, { 'info.name': '  ', 'info.creator': '\n' }, ctx)).toEqual({ 'info.name': 'name', 'info.creator': 'creator' });
    const ok = { 'info.name': 'IG', 'info.creator': 'Ilinca' };
    expect(validateStep(1, { ...ok, 'info.followers': '690' }, ctx)).toEqual({});
    for (const bad of ['-1', '1.5', '1e3', 'abc', '99999999999']) expect(validateStep(1, { ...ok, 'info.followers': bad }, ctx), bad).toEqual({ 'info.followers': 'followers' });
    expect(validateStep(1, { ...ok, 'info.url': 'instagram.com/ilinca' }, ctx)).toEqual({});
    for (const bad of ['javascript:alert(1)', 'ftp://x.com', 'nodot']) expect(validateStep(1, { ...ok, 'info.url': bad }, ctx), bad).toEqual({ 'info.url': 'url' });
    expect(validateStep(1, { ...ok, 'info.platform': 'myspace', 'info.status': 'huge' }, ctx)).toEqual({ 'info.platform': 'platform', 'info.status': 'status' });
    expect(validateStep(1, { ...ok, 'info.name': 'x'.repeat(121) }, ctx)).toEqual({ 'info.name': 'tooLong' });
  });

  it('step 4: the follower target must be above the current count, dates in the future', () => {
    expect(validateStep(4, {}, ctx)).toEqual({});
    expect(validateStep(4, { 'objectives.followerTarget': '690' }, ctx)).toEqual({ 'objectives.followerTarget': 'target' });
    expect(validateStep(4, { 'objectives.followerTarget': '691' }, ctx)).toEqual({});
    expect(validateStep(4, { 'objectives.followerTarget': '10' }, { ...ctx, currentFollowers: null })).toEqual({});
    expect(validateStep(4, { 'objectives.followerTarget': '0' }, { ...ctx, currentFollowers: null })).toEqual({ 'objectives.followerTarget': 'target' });
    expect(validateStep(4, { 'objectives.followerDate': '2026-12-30' }, ctx)).toEqual({ 'objectives.followerDate': 'future' });
    expect(validateStep(4, { 'objectives.incomeDate': '2026-12-31' }, ctx)).toEqual({});
    expect(validateStep(4, { 'objectives.incomeDate': '2027-02-30' }, ctx)).toEqual({ 'objectives.incomeDate': 'date' });
    expect(validateStep(4, { 'objectives.incomeTarget': '8.000' }, ctx)).toEqual({ 'objectives.incomeTarget': 'number' });
  });

  it('autosave keeps what is safe and drops what would fail', () => {
    const v = draftValues(1, { 'info.name': '', 'info.creator': 'Ilinca', 'info.followers': 'abc', 'info.country': 'Romania' }, ctx);
    expect(v).toEqual({ 'info.creator': 'Ilinca', 'info.country': 'Romania' });
    /* A target below the current count or a past date is still the creator's answer: it is kept as a draft. */
    expect(draftValues(4, { 'objectives.followerTarget': '5', 'objectives.followerDate': '2020-01-01', 'objectives.incomeTarget': 'x' }, ctx))
      .toEqual({ 'objectives.followerTarget': '5', 'objectives.followerDate': '2020-01-01' });
  });

  it('resumes at the furthest step reached, then at the strategy', () => {
    expect(resumeStep({ onboarding_step: 3, onboarded: false }, false)).toBe(3);
    expect(resumeStep({ onboarding_step: 6, onboarded: false }, false)).toBe(5);
    expect(resumeStep({ onboarding_step: 6, onboarded: true }, false)).toBe(6);
    expect(resumeStep({ onboarding_step: 6, onboarded: true }, true)).toBe(5);
    expect(resumeStep({ onboarding_step: 0, onboarded: false }, false)).toBe(1);
  });
});

describe('form mapping', () => {
  const row: ProjectFields = { name: 'IG', creator_name: 'Ilinca', platform: 'instagram', account_url: '', followers: 690, country: 'RO', primary_language: 'ro', account_status: 'growing',
    profile: { enjoy: 'alerg', refuse: 'copiii' }, audience: { ideal: 'mame' }, objectives: { followerTarget: '50000' }, extra: 'x' };

  it('maps a row to form values and back to a validated update', () => {
    const v = valuesFromProject(row);
    expect(v).toMatchObject({ 'info.name': 'IG', 'info.followers': '690', 'profile.enjoy': 'alerg', 'objectives.followerTarget': '50000', 'profile.style': '' });
    const p1 = patchFromValues(1, { ...v, 'info.url': ' instagram.com/ilinca ', 'info.followers': '' }, row);
    expect(ProjectUpdate.parse(p1)).toMatchObject({ accountUrl: 'https://instagram.com/ilinca', followers: null, name: 'IG' });
    expect(patchFromValues(2, { 'profile.enjoy': ' inot ', 'profile.refuse': '' }, row)).toEqual({ profile: { enjoy: 'inot' } });
    expect(patchFromValues(3, {}, row)).toEqual({ audience: { ideal: 'mame' } });
    expect(patchFromValues(5, { extra: 'y' }, row)).toEqual({ extra: 'y' });
    expect(valuesFromProject(null)['info.platform']).toBe('instagram');
  });

  it('rejects unknown keys and non-http links at the server boundary', () => {
    expect(() => ProjectUpdate.parse({ profile: { enjoy: 'x', hack: 'y' } })).toThrow(ZodError);
    expect(() => ProjectUpdate.parse({ accountUrl: 'javascript:alert(1)' })).toThrow(ZodError);
    expect(normaliseUrl('javascript:alert(1)')).toBe('javascript:alert(1)');
  });
});

describe('follow-up questions', () => {
  it('reads stored questions leniently and keeps answers when new questions share an id', () => {
    const prev = parseFollowups([{ id: 'refuse', question: 'Q1', answer: 'A1' }, { id: '', question: 'x' }, 'junk', { id: 'goal', question: 'Q2', skipped: true }]);
    expect(prev).toEqual([{ id: 'refuse', question: 'Q1', answer: 'A1', skipped: false }, { id: 'goal', question: 'Q2', answer: '', skipped: true }]);
    expect(mergeFollowups(prev, [{ id: 'refuse', question: 'Q1b' }, { id: 'style', question: 'Q3' }]))
      .toEqual([{ id: 'refuse', question: 'Q1b', answer: 'A1', skipped: false }, { id: 'style', question: 'Q3', answer: '', skipped: false }]);
  });
  it('folds answers into empty profile fields only', () => {
    const fu = [{ id: 'refuse', question: 'q', answer: 'fete', skipped: false }, { id: 'style', question: 'q', answer: 'ironic', skipped: true }, { id: 'problems', question: 'q', answer: 'timp', skipped: false }];
    expect(foldFollowups(fu, { style: 'scurt' }, { problems: 'deja' })).toEqual({ profile: { style: 'scurt', refuse: 'fete' }, audience: { problems: 'deja' } });
  });
  it('validates answer input', () => {
    expect(FollowupAnswers.parse({ answers: { refuse: ' x ' } })).toEqual({ answers: { refuse: 'x' }, skipped: [] });
    expect(() => FollowupAnswers.parse({ answers: {}, extra: 1 })).toThrow(ZodError);
    expect(() => FollowupAnswers.parse({ skipped: Array(6).fill('a') })).toThrow(ZodError);
  });
});

describe('strategy document', () => {
  const result = {
    sections: Object.fromEntries(STRATEGY_SECTIONS.map((k) => [k, { body: `${k} body\nsecond line`, said: '', hypothesis: '' }])) as never,
    pillars: [{ name: 'A', share: 40, why: '', series: '', ideas: ['i'] }, { name: 'B', share: 40, why: '', series: '', ideas: [] }, { name: 'C', share: 40, why: '', series: '', ideas: [] }],
  };
  it('turns a job result into a document whose pillar shares add up to 100', () => {
    const doc = docFromResult(result);
    expect(doc.pillars.pillars.map((p) => p.share)).toEqual([34, 33, 33]);
    expect(positioningLine(doc)).toBe('positioning body');
    expect(StrategyDocInput.parse(doc)).toBeTruthy();
  });
  it('normalises shares', () => {
    expect(normaliseShares([60, 40])).toEqual([60, 40]);
    expect(normaliseShares([0, 0, 0])).toEqual([34, 33, 33]);
    expect(normaliseShares([1, 1, 1, 1]).reduce((a, b) => a + b)).toBe(100);
    expect(normaliseShares([])).toEqual([]);
  });
  it('reads damaged stored documents without throwing', () => {
    const d = parseDoc({ positioning: { body: 1 }, pillars: { pillars: [{ name: '' }, { name: 'X', share: 'a' }] }, evil: { body: 'x' } });
    expect(d.positioning).toEqual({ body: '', said: '', hypothesis: '' });
    expect(d.pillars.pillars).toEqual([{ name: 'X', share: 100, why: '', series: '', ideas: [] }]);
    expect('evil' in d).toBe(false);
  });
  it('lists the sections changed between versions', () => {
    const a = docFromResult(result);
    const b = { ...a, tone: { ...a.tone, body: 'new' } };
    expect(changedSections(null, a)).toBe('first');
    expect(changedSections(a, b)).toEqual(['tone']);
    expect(changedSections(a, a)).toEqual([]);
  });
  it('summarises facts and hypotheses for later jobs', () => {
    const doc = parseDoc({ audience: { body: 'b', said: 'mame', hypothesis: 'h' } });
    expect(strategySummary(doc).audience).toBe('Said: mame\nb\nHypothesis: h');
    expect(strategySummary(doc).uvp).toBeUndefined();
  });
  it('validates a section edit', () => {
    expect(SectionEdit.parse({ section: 'tone', body: ' x ' })).toEqual({ section: 'tone', body: 'x' });
    expect(() => SectionEdit.parse({ section: 'secret', body: 'x' })).toThrow(ZodError);
    expect(() => SectionEdit.parse({ section: 'tone', body: 'x'.repeat(4001) })).toThrow(ZodError);
    expect(() => SectionEdit.parse({ section: 'tone', body: 'x', status: 'approved' })).toThrow(ZodError);
  });
});
