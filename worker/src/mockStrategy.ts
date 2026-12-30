/* AI_MODE=mock for the onboarding jobs: follow-up questions and the creator strategy, composed from the creator's
   own answers like prototype/js/ai.js (followups(), strategy()). Not a language model: it reads the answers with
   bilingual word lists and fills fixed sentences in the job language. The envelope says mode "mock" and the app
   labels it. */
import type { JobInput, JobResult, Lang } from './contract.ts';
import { MOCK_TEXT } from './mockText.ts';

type Dict = (typeof MOCK_TEXT)['en'];
type Key = keyof Dict;
type Params = Record<string, string | number>;
type Project = JobInput<'strategy'>['project'];

const INTL: Record<Lang, string> = { ro: 'ro-RO', en: 'en-GB' };

function makeL(lang: Lang) {
  const dict = MOCK_TEXT[lang] as unknown as Record<string, unknown>;
  const rules = new Intl.PluralRules(INTL[lang]);
  const num = (n: number, o?: Intl.NumberFormatOptions) => n.toLocaleString(INTL[lang], o);
  const L = (key: Key, params: Params = {}): string => {
    let m = dict[key] ?? (MOCK_TEXT.en as unknown as Record<string, unknown>)[key];
    if (m && typeof m === 'object' && !Array.isArray(m)) {
      const forms = m as Record<string, string>;
      m = forms[rules.select(Number(params.n ?? 0))] ?? forms.other;
    }
    if (typeof m !== 'string') return '';
    return m.replace(/\{(\w+)\}/g, (w, k: string) => (k in params ? (k === 'n' && typeof params[k] === 'number' ? num(params[k] as number) : String(params[k])) : w));
  };
  const list = (key: Key): string[] => { const v = dict[key]; return Array.isArray(v) ? [...(v as string[])] : []; };
  return { L, list, num };
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const words = (alts: string) => new RegExp(`(?<!\\p{L})(?:${alts})(?!\\p{L})`, 'iu');

const all = (p: Project) => [p.profile, p.audience, p.objectives].map((o) => Object.values(o).join(' ')).join(' ') + ' ' + p.extra + ' ' + p.followupAnswers.map((f) => f.answer).join(' ');

export function role(p: Project): 'mom' | 'dad' | 'parent' | null {
  const t = all(p);
  if (words('mom|mum|mother|motherhood|moms|mamă|mama|mame|mami|mămică|mămici|mamica|mamici|mamicilor|mămicilor|maternitate|maternității|maternitatii|mamele').test(t)) return 'mom';
  if (words('dad|father|fatherhood|tată|tata|tatăl|tatal|tati|tătic|tatic|tați|tati|paternitate').test(t)) return 'dad';
  if (words('kids|children|parent|copii|copiii|copil|copilul|părinte|parinte|părinți|parinti').test(t)) return 'parent';
  return null;
}

const audienceNoun = (p: Project) => {
  const t = `${p.audience.ideal ?? ''} ${p.audience.gender ?? ''}`;
  if (/moms?|mothers?|mame|mămici|mamici|mamele/i.test(t)) return 'mom';
  return 'other';
};

/* Romanian answers come as verbs ("Imi place sa alerg, sa inot"); the strategy text needs nouns ("alergat, inot"). */
const RO_NOUNS: [RegExp, string][] = [[/^alerg(?!\p{L})/iu, 'alergat'], [/^[îi]not(?!\p{L})/iu, 'inot'], [/^merg (cu|pe) biciclet[ăa]/iu, 'mers pe bicicleta'], [/^merg pe munte/iu, 'drumetii pe munte'],
  [/^c[ăa]l[ăa]toresc/iu, 'calatorii'], [/^g[ăa]tesc/iu, 'gatit'], [/^fac sport/iu, 'sport'], [/^fac(em)? prostioare/iu, 'prostioare'], [/^fac yoga/iu, 'yoga'], [/^dansez/iu, 'dans'],
  [/^citesc/iu, 'citit'], [/^pictez/iu, 'pictura'], [/^ar[ăa]t cum e /iu, ''], [/^ar[ăa]t /iu, ''], [/^le [îi]ncurajez pe /iu, 'incurajarea altor '], [/^[îi]ncurajez /iu, 'incurajarea ']];
const asNoun = (x: string) => { for (const [re, to] of RO_NOUNS) if (re.test(x)) return x.replace(re, to).trim(); return x; };

export function interests(p: Project): string[] {
  const t = `${p.profile.enjoy ?? ''}, ${p.profile.topics ?? ''}`;
  return t.replace(/^\s*(i (really )?(enjoy|love|like)|îmi place( mult)?( să)?|imi place( mult)?( sa)?|ador( să| sa)?|iubesc( să| sa)?)\s*/iu, '')
    .split(/,|;|\n|(?<!\p{L})(?:and|și|si)(?!\p{L})/iu)
    .map((x) => (x || '').replace(/^\s*(i (enjoy|love|like)|doing|sharing|talking about|encouraging|să |sa |fac |împărtășesc |impartasesc |vorbesc despre |încurajez |incurajez |povestesc despre )\s*/iu, '').trim())
    .map(asNoun).filter((x) => x.length > 2 && x.length < 70);
}

const BUCKETS = [
  { id: 'fitness', re: /run|cycl|swim|gym|fitness|train|yoga|race|sport|workout|hik|alerg|ciclism|biciclet|înot|inot|bazin|sală|sala|antren|maraton|cros|drumeț|drumet|munte/i },
  { id: 'family', re: /mother|mom|kid|child|parent|famil|mamă|mama|mame|mămic|mamic|copi|părint|parint|maternit/i },
  { id: 'travel', re: /travel|trip|holiday|vacation|călăt|calat|excursi|vacanț|vacant/i },
  { id: 'humour', re: /funny|humou?r|laugh|joke|silly|amuzant|umor|râd|rad|glum|haios|nebunii|prostioare/i },
  { id: 'self', re: /women|prioriti|themselves|self|confiden|encourag|femei|priorit|încreder|increder|încuraj|incuraj|pe ele/i },
  { id: 'food', re: /food|cook|recipe|eat|nutrition|mânc|manc|gătit|gatit|rețet|retet|nutriț|nutrit/i },
  { id: 'business', re: /business|work|career|entrepreneur|money|afacer|carier|antreprenor|bani/i },
] as const;
type Bucket = (typeof BUCKETS)[number]['id'];

export function pillars(p: Project, lang: Lang): JobResult<'strategy'>['pillars'] {
  const { L, list } = makeL(lang);
  const it = interests(p);
  const t = it.join(' | ') + ' ' + all(p);
  const r = role(p);
  const name = (id: Bucket) => {
    if (id === 'fitness') return L(r === 'mom' ? 'ai.bucket.fitness.nameMom' : r ? 'ai.bucket.fitness.nameKids' : 'ai.bucket.fitness.name');
    if (id === 'family') return L(r === 'mom' ? 'ai.bucket.family.nameMom' : 'ai.bucket.family.name');
    return L(`ai.bucket.${id}.name` as Key);
  };
  const ps = BUCKETS.filter((b) => b.re.test(t)).slice(0, 4)
    .map((b) => ({ name: name(b.id), why: L(`ai.bucket.${b.id}.why` as Key), series: L(`ai.bucket.${b.id}.series` as Key), ideas: list(`ai.bucket.${b.id}.ideas` as Key) }));
  for (const i of it) {
    if (ps.length >= 3) break;
    ps.push({ name: cap(i).slice(0, 80), why: L('ai.pillar.ownWhy'), series: L('ai.pillar.ownSeries', { x: cap(i) }).slice(0, 200), ideas: [L('ai.pillar.ownIdea1', { x: i }), L('ai.pillar.ownIdea2', { x: i }), L('ai.pillar.ownIdea3', { x: i })].map((s) => s.slice(0, 200)) });
  }
  /* The contract needs at least two pillars: fall back to everyday life and community. */
  if (ps.length < 2) for (const id of ['family', 'self'] as const) if (ps.length < 2 && !ps.some((x) => x.name === name(id))) ps.push({ name: name(id), why: L(`ai.bucket.${id}.why` as Key), series: L(`ai.bucket.${id}.series` as Key), ideas: list(`ai.bucket.${id}.ideas` as Key) });
  const shares = ps.length === 4 ? [35, 30, 20, 15] : ps.length === 3 ? [40, 35, 25] : [60, 40];
  return ps.map((x, i) => ({ ...x, share: shares[i] ?? 10 }));
}

/* ---------- follow-up questions ---------- */

export function mockFollowups(input: JobInput<'followups'>, lang: Lang): JobResult<'followups'> {
  const { L } = makeL(lang);
  const p = input.project;
  const q: { id: string; question: string }[] = [];
  if (!p.profile.refuse) q.push({ id: 'refuse', question: L(role(p) ? 'ai.fu.refuseKids' : 'ai.fu.refuse') });
  if (!p.audience.problems) q.push({ id: 'problems', question: L('ai.fu.problems') });
  if (!p.objectives.followerTarget && !p.objectives.incomeTarget) q.push({ id: 'goal', question: L('ai.fu.goal') });
  if (!p.profile.style) q.push({ id: 'style', question: L('ai.fu.style') });
  if (!q.length) q.push({ id: 'time', question: L('ai.fu.time') });
  return { questions: q.slice(0, 3) };
}

/* ---------- strategy ---------- */

/** Whole months from `today` to `date` (YYYY-MM-DD), or null when the date is missing or past. */
export function monthsUntil(date: string | undefined, today: string): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const m = (new Date(`${date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / (1000 * 60 * 60 * 24 * 30.4);
  return m > 0 ? Math.max(1, Math.round(m)) : null;
}

const SECTIONS = ['positioning', 'uvp', 'audience', 'personas', 'pillars', 'formats', 'frequency', 'community', 'growth', 'partnerships', 'monetisation', 'tone', 'series', 'experiments'] as const;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function mockStrategy(input: JobInput<'strategy'>, lang: Lang, now = new Date()): JobResult<'strategy'> {
  const { L, num } = makeL(lang);
  const p = input.project;
  const today = input.today ?? now.toISOString().slice(0, 10);
  const { info } = p, pr = p.profile, au = p.audience, ob = p.objectives;
  const name = info.creatorName || L('ai.you');
  const r = role(p);
  const ps = pillars(p, lang);
  const noun = audienceNoun(p);
  const fol = info.followers ?? 0;
  const target = Number(ob.followerTarget) || 0;
  const m = monthsUntil(ob.followerDate, today);
  const it = interests(p);
  const n0 = (x: number) => num(x, { maximumFractionDigits: 0 });
  const date = (iso: string | undefined) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(INTL[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
  const followers = (n: number) => L('common.followers', { n });

  let growthMath = L('ai.st.growthNone');
  if (target && fol && m) {
    const mult = target / fol;
    const rate = (Math.pow(mult, 1 / m) - 1) * 100;
    growthMath = `${L('ai.st.growthMath', { from: followers(fol), to: followers(target), months: L('ai.st.months', { n: m }), mult: n0(mult), rate: n0(rate) })} ${L(rate > 15 ? 'ai.st.growthAmbitious' : 'ai.st.growthRealistic')} ${L('ai.st.growthNote')}`;
  }
  const income = Number(ob.incomeTarget) || 0;
  const incomeNote = income ? L('ai.st.income', { income: num(income), followers: followers(fol) }) : L('ai.st.incomeNone');
  const what = it.slice(0, 3).join(', ') || L('ai.st.everyday');
  const topic = it[0] || L('ai.st.everyday');

  const S: Record<(typeof SECTIONS)[number], { body: string; said: string; hypothesis: string }> = Object.fromEntries(SECTIONS.map((k) => [k, { body: '', said: '', hypothesis: '' }])) as never;
  S.positioning.body = L(r === 'mom' ? 'ai.st.positioningMom' : 'ai.st.positioning', { name, what }) + (pr.different ? ' ' + L('ai.st.inYourWords', { quote: clip(pr.different, 600) }) : '') + '\n\n' + L(r === 'mom' ? 'ai.st.lineMom' : 'ai.st.line', { topic, Topic: cap(topic) });
  S.uvp.body = L('ai.st.uvp') + (pr.values ? '\n\n' + L('ai.st.values', { values: clip(pr.values, 600) }) : '');
  S.audience.said = [au.ideal, au.age && L('ai.st.age', { age: au.age }), au.location, au.interests && L('ai.st.interests', { x: au.interests }), au.problems && L('ai.st.problems', { x: au.problems }), au.aspirations && L('ai.st.aspirations', { x: au.aspirations })]
    .filter(Boolean).join('\n') || L('ai.st.nothing');
  S.audience.hypothesis = L(noun === 'mom' ? 'ai.st.audienceHypMom' : 'ai.st.audienceHyp');
  S.personas.body = L('ai.st.personas');
  S.personas.hypothesis = L('ai.st.personasHyp');
  S.pillars.body = ps.map((x) => L('ai.st.pillarLine', { name: x.name, share: x.share, why: x.why })).join('\n');
  S.formats.body = L('ai.st.formats');
  S.frequency.body = L(/3[–-]?4|three|four|trei|patru/i.test(p.extra + ' ' + p.followupAnswers.map((f) => f.answer).join(' ')) ? 'ai.st.frequencySaid' : 'ai.st.frequency');
  S.community.body = L('ai.st.community', { group: L(noun === 'mom' ? 'ai.st.groupMom' : 'ai.st.group') }) + (au.community ? '\n\n' + L('ai.st.communityWant', { x: clip(au.community, 600) }) : '');
  S.growth.body = L('ai.st.growth') + '\n\n' + growthMath;
  S.growth.said = target ? L('ai.st.target', { target: followers(target), date: date(ob.followerDate) }) : '';
  S.growth.hypothesis = L('ai.st.growthHyp');
  S.partnerships.body = (ob.partners ? L('ai.st.partnersNamed', { x: clip(ob.partners, 600) }) : L('ai.st.partnersNone')) + '\n' + L('ai.st.partnerships', { industries: clip(ob.industries || L('ai.st.yourIndustries'), 300) });
  const ownProduct = !!ob.monetisation && /plan|course|program|product|curs|produs|ghid/i.test(ob.monetisation);
  S.monetisation.body = L('ai.st.monetisation', { stage3: ownProduct ? L('ai.st.ownProductSaid', { x: clip(ob.monetisation ?? '', 400) }) : L('ai.st.ownProduct') }) + '\n\n' + incomeNote + '\n\n' + L('ai.st.noGuarantee');
  S.monetisation.hypothesis = L('ai.st.monetisationHyp');
  S.tone.body = (pr.style ? clip(pr.style, 1000) : L('ai.st.toneDefault')) + '\n' + L('ai.st.tone') + (pr.personality ? '\n' + L('ai.st.personality', { x: clip(pr.personality, 600) }) : '');
  S.series.body = ps.map((x) => L('ai.st.seriesLine', { series: x.series, name: x.name.toLowerCase() })).join('\n');
  S.experiments.body = L('ai.st.experiments');
  for (const k of SECTIONS) { S[k].body = clip(S[k].body, 4000); S[k].said = clip(S[k].said, 2000); S[k].hypothesis = clip(S[k].hypothesis, 2000); }
  return { sections: S, pillars: ps };
}
