/* Onboarding steps 1-5: which fields each step has, how a project row maps to form values and back, and the step
   rules (required names, whole-number followers, follower target above current, dates in the future).
   Pure and client-safe: the form uses it for instant feedback, the server actions use it again before saving.
   Ported from prototype/js/views-setup.js (OB_FIELDS and the submit checks). */
import { PLATFORMS } from '@/shared/ai/schemas';

export const ACCOUNT_STATUSES = ['new', 'growing', 'established'] as const;
export const PROFILE_KEYS = ['enjoy', 'different', 'topics', 'camera', 'refuse', 'values', 'personality', 'style'] as const;
export const AUDIENCE_KEYS = ['ideal', 'age', 'gender', 'location', 'interests', 'problems', 'aspirations', 'follow', 'community'] as const;
export const OBJECTIVE_KEYS = ['followerTarget', 'followerDate', 'incomeTarget', 'incomeDate', 'monetisation', 'partners', 'industries', 'other'] as const;

export const STEP_IDS = ['project', 'creator', 'audience', 'goals', 'more', 'strategy'] as const;
export const FORM_STEPS = [1, 2, 3, 4, 5] as const;
export type FormStep = (typeof FORM_STEPS)[number];
export const isFormStep = (n: number): n is FormStep => Number.isInteger(n) && n >= 1 && n <= 5;

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'radios' | 'url';
export type FieldDef = {
  /** Form name and i18n id: ob.f.<name>.label / .ph */
  name: string;
  type: FieldType;
  required?: boolean;
  wide?: boolean;
  rows?: number;
  options?: readonly string[];
  /** Has an ob.f.<name>.ph placeholder. */
  ph?: boolean;
  inputMode?: 'numeric';
  maxLength: number;
};

const ta = (name: string, o: Partial<FieldDef> = {}): FieldDef => ({ name, type: 'textarea', maxLength: 4000, ...o });

export const STEP_FIELDS: Record<FormStep, FieldDef[]> = {
  1: [
    { name: 'info.name', type: 'text', required: true, ph: true, maxLength: 120 },
    { name: 'info.creator', type: 'text', required: true, ph: true, maxLength: 120 },
    { name: 'info.platform', type: 'radios', options: PLATFORMS, wide: true, maxLength: 20 },
    { name: 'info.url', type: 'url', ph: true, maxLength: 300 },
    { name: 'info.followers', type: 'number', ph: true, inputMode: 'numeric', maxLength: 12 },
    { name: 'info.country', type: 'text', ph: true, maxLength: 80 },
    { name: 'info.language', type: 'text', ph: true, maxLength: 80 },
    { name: 'info.status', type: 'radios', options: ACCOUNT_STATUSES, wide: true, maxLength: 20 },
  ],
  2: [
    ta('profile.enjoy', { rows: 6, wide: true, ph: true }),
    ta('profile.different'), ta('profile.topics'), ta('profile.camera'), ta('profile.refuse'),
    ta('profile.values'), ta('profile.personality'), ta('profile.style', { wide: true }),
  ],
  3: [
    ta('audience.ideal', { rows: 3, wide: true, ph: true }),
    { name: 'audience.age', type: 'text', ph: true, maxLength: 200 },
    { name: 'audience.gender', type: 'text', maxLength: 200 },
    { name: 'audience.location', type: 'text', maxLength: 400 },
    { name: 'audience.interests', type: 'text', maxLength: 1000 },
    ta('audience.problems'), ta('audience.aspirations'), ta('audience.follow'), ta('audience.community'),
  ],
  4: [
    { name: 'objectives.followerTarget', type: 'number', ph: true, inputMode: 'numeric', maxLength: 12 },
    { name: 'objectives.followerDate', type: 'date', maxLength: 10 },
    { name: 'objectives.incomeTarget', type: 'number', ph: true, inputMode: 'numeric', maxLength: 12 },
    { name: 'objectives.incomeDate', type: 'date', maxLength: 10 },
    ta('objectives.monetisation', { wide: true }), ta('objectives.partners', { ph: true }), ta('objectives.industries'), ta('objectives.other', { wide: true }),
  ],
  5: [ta('extra', { rows: 6, wide: true, ph: true, maxLength: 8000 })],
};

export type Values = Record<string, string>;

/* ---------- project row <-> form values ---------- */

export type ProjectFields = {
  name: string; creator_name: string; platform: string; account_url: string; followers: number | null;
  country: string; primary_language: string; account_status: string;
  profile: unknown; audience: unknown; objectives: unknown; extra: string;
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

export function valuesFromProject(p: ProjectFields | null): Values {
  const v: Values = {
    'info.name': p?.name ?? '', 'info.creator': p?.creator_name ?? '', 'info.platform': p?.platform ?? 'instagram',
    'info.url': p?.account_url ?? '', 'info.followers': p?.followers == null ? '' : String(p.followers),
    'info.country': p?.country ?? '', 'info.language': p?.primary_language ?? '', 'info.status': p?.account_status ?? 'new',
    extra: p?.extra ?? '',
  };
  const groups = [['profile', PROFILE_KEYS, p?.profile], ['audience', AUDIENCE_KEYS, p?.audience], ['objectives', OBJECTIVE_KEYS, p?.objectives]] as const;
  for (const [g, keys, data] of groups) for (const k of keys) v[`${g}.${k}`] = str(obj(data)[k]);
  return v;
}

/** The ProjectUpdate input (see src/server/validation/project.ts) for one step's fields. */
export function patchFromValues(step: FormStep, values: Values, current: ProjectFields | null): Record<string, unknown> {
  const get = (k: string) => values[k] ?? '';
  const group = (g: 'profile' | 'audience' | 'objectives', keys: readonly string[]) => {
    const prev = obj(current?.[g]);
    const out: Record<string, string> = {};
    for (const k of keys) { const val = k in prev ? str(prev[k]) : ''; if (val) out[k] = val; }
    for (const k of keys) { if (`${g}.${k}` in values) { const val = get(`${g}.${k}`).trim(); if (val) out[k] = val; else delete out[k]; } }
    return out;
  };
  switch (step) {
    case 1: {
      const patch: Record<string, unknown> = {};
      const map: [string, string][] = [['info.name', 'name'], ['info.creator', 'creatorName'], ['info.platform', 'platform'], ['info.url', 'accountUrl'],
        ['info.followers', 'followers'], ['info.country', 'country'], ['info.language', 'primaryLanguage'], ['info.status', 'accountStatus']];
      for (const [f, k] of map) if (f in values) patch[k] = f === 'info.url' ? normaliseUrl(get(f)) : get(f).trim();
      return patch;
    }
    case 2: return { profile: group('profile', PROFILE_KEYS) };
    case 3: return { audience: group('audience', AUDIENCE_KEYS) };
    case 4: return { objectives: group('objectives', OBJECTIVE_KEYS) };
    case 5: return 'extra' in values ? { extra: get('extra') } : {};
  }
}

/** "instagram.com/x" -> "https://instagram.com/x"; anything that is not http(s) stays as typed (and fails validation). */
export function normaliseUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return s;
  return `https://${s}`;
}

/* ---------- rules ---------- */

export type FieldError = 'name' | 'creator' | 'followers' | 'url' | 'number' | 'date' | 'future' | 'target' | 'platform' | 'status' | 'tooLong';
export type StepErrors = Record<string, FieldError>;

const WHOLE = /^\d{1,10}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isWholeNumber = (s: string) => WHOLE.test(s.trim()) && Number(s) <= 1_000_000_000;
export const isIsoDate = (s: string) => ISO_DATE.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const isHttpUrl = (s: string) => { try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname.includes('.'); } catch { return false; } };

/** Today as YYYY-MM-DD in UTC. */
export const todayIso = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * Checks one step. `currentFollowers` is the saved (or, on step 1, typed) follower count; `today` is YYYY-MM-DD.
 * Empty optional fields are fine. Returns field name -> error code; empty when the step can be submitted.
 */
export function validateStep(step: FormStep, values: Values, ctx: { currentFollowers: number | null; today: string }): StepErrors {
  const e: StepErrors = {};
  const v = (k: string) => (values[k] ?? '').trim();
  for (const f of STEP_FIELDS[step]) if (v(f.name).length > f.maxLength) e[f.name] = 'tooLong';
  if (step === 1) {
    if (!v('info.name')) e['info.name'] = 'name';
    if (!v('info.creator')) e['info.creator'] = 'creator';
    if (v('info.followers') && !isWholeNumber(v('info.followers'))) e['info.followers'] = 'followers';
    if (v('info.url') && !isHttpUrl(normaliseUrl(v('info.url')))) e['info.url'] = 'url';
    if (v('info.platform') && !(PLATFORMS as readonly string[]).includes(v('info.platform'))) e['info.platform'] = 'platform';
    if (v('info.status') && !(ACCOUNT_STATUSES as readonly string[]).includes(v('info.status'))) e['info.status'] = 'status';
  }
  if (step === 4) {
    for (const k of ['objectives.followerTarget', 'objectives.incomeTarget']) if (v(k) && !isWholeNumber(v(k))) e[k] = 'number';
    for (const k of ['objectives.followerDate', 'objectives.incomeDate']) {
      if (!v(k)) continue;
      if (!isIsoDate(v(k))) e[k] = 'date';
      else if (v(k) <= ctx.today) e[k] = 'future';
    }
    const target = v('objectives.followerTarget');
    if (target && !e['objectives.followerTarget'] && Number(target) <= (ctx.currentFollowers ?? 0)) e['objectives.followerTarget'] = 'target';
  }
  return e;
}

/** For autosave: the values that are safe to store now (invalid or empty-required ones are left out, not saved). */
export function draftValues(step: FormStep, values: Values, ctx: { currentFollowers: number | null; today: string }): Values {
  const errors = validateStep(step, values, ctx);
  const out: Values = {};
  for (const f of STEP_FIELDS[step]) {
    if (!(f.name in values)) continue;
    const err = errors[f.name];
    /* A target that is not above the current count, or a past date, is still the creator's answer: keep it as a draft. */
    if (err && err !== 'target' && err !== 'future') continue;
    out[f.name] = values[f.name] ?? '';
  }
  return out;
}

/** Which step to resume at: the furthest one reached, capped at 5 until onboarding is submitted. */
export function resumeStep(p: { onboarding_step: number; onboarded: boolean }, hasApproved: boolean): number {
  if (p.onboarded && !hasApproved) return 6;
  return Math.min(5, Math.max(1, p.onboarding_step || 1));
}

/* ---------- follow-up questions (stored in projects.followups) ---------- */

export type Followup = { id: string; question: string; answer: string; skipped: boolean };

export function parseFollowups(raw: unknown): Followup[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const o = obj(x);
    const id = str(o.id), question = str(o.question);
    if (!id || !question) return [];
    return [{ id, question, answer: str(o.answer), skipped: o.skipped === true }];
  }).slice(0, 5);
}

/** New questions from a job; answers to a question with the same id are kept. */
export function mergeFollowups(prev: Followup[], questions: { id: string; question: string }[]): Followup[] {
  return questions.slice(0, 5).map((q) => {
    const old = prev.find((p) => p.id === q.id);
    return { id: q.id, question: q.question, answer: old?.answer ?? '', skipped: false };
  });
}

/**
 * When onboarding is submitted, answers to the prototype's known questions fill the matching empty profile fields,
 * so the strategy and every later job see them as the creator's own facts.
 */
export function foldFollowups(fu: Followup[], profile: Record<string, string>, audience: Record<string, string>) {
  const p = { ...profile }, a = { ...audience };
  for (const q of fu) {
    const ans = q.answer.trim();
    if (!ans || q.skipped) continue;
    if (q.id === 'refuse' && !p.refuse) p.refuse = ans;
    if (q.id === 'style' && !p.style) p.style = ans;
    if (q.id === 'problems' && !a.problems) a.problems = ans;
  }
  return { profile: p, audience: a };
}
