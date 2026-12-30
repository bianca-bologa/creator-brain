/* AI_MODE=mock for the content jobs: image analysis, angles and generated content, composed from the creator's story
   and answers like prototype/js/ai.js (angles(), content()). Not a language model: it reads the story with bilingual
   patterns and fills fixed sentences in the job language. The photos are never downloaded in mock mode, so the
   analysis says plainly that it did not look at them. The envelope says mode "mock" and the app labels it. */
import type { JobInput, JobResult, Lang } from './contract.ts';
import { MOCK_CONTENT_TEXT } from './mockContentText.ts';
import { pillars, role } from './mockStrategy.ts';

type Params = Record<string, string | number>;
type Project = JobInput<'angles'>['project'];
type Story = JobInput<'angles'>['story'];

function makeL(lang: Lang) {
  const dict = MOCK_CONTENT_TEXT[lang] as unknown as Record<string, unknown>;
  const en = MOCK_CONTENT_TEXT.en as unknown as Record<string, unknown>;
  const L = (key: string, params: Params = {}): string => {
    const m = dict[key] ?? en[key];
    if (typeof m !== 'string') return '';
    return m.replace(/\{(\w+)\}/g, (w, k: string) => (k in params ? String(params[k]) : w));
  };
  const list = (key: string): string[] => { const v = dict[key]; return Array.isArray(v) ? [...(v as string[])] : []; };
  return { L, list };
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const endStop = (s: string) => (/[.!?…]$/u.test(s) ? s : s + '.');
const short = (s: string, n = 110) => {
  const t = String(s || '').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '') + '…';
};

const ACTS: [RegExp, string][] = [
  [/swim|pool|lengths?|înot|inot|bazin|piscin|lungimi/i, 'swim'], [/\brun|running|jog|5k|10k|marathon|alerg|maraton|semimaraton/i, 'run'],
  [/cycl|bike|ride|biciclet|ciclism|pedal/i, 'ride'], [/gym|workout|lift|train|sală|sala de|antrenament|greutăți|greutati|haltere/i, 'train'],
  [/yoga|pilates|stretch|întinder|intinder|stretching/i, 'stretch'], [/hike|hiking|mountain|trail|drumeț|drumet|munte|traseu/i, 'hike'],
  [/travel|trip|airport|flight|holiday|călători|calatori|excursi|aeroport|zbor|vacanț|vacant/i, 'travel'],
  [/cook|bake|recipe|kitchen|gătit|gatit|gătesc|gatesc|copt|rețet|retet|bucătări|bucatari/i, 'cook'],
];

export function readStory(st: Story, lang: Lang) {
  const { L } = makeL(lang);
  const t = [st.story, st.happened, st.emotion, st.message, st.particular].join(' ');
  const act = ACTS.find((x) => x[0].test(t))?.[1] ?? 'other';
  const en = t.match(/\b(\d{1,2}(?:[:.]\d{2})?)\s?(AM|PM|am|pm)\b/);
  const ro = t.match(/(?:\bla|\bde la|\bora|\bpe la)\s+(\d{1,2}(?:[:.]\d{2})?)(?!\d)/i) ?? t.match(/\b(\d{1,2}[:.]\d{2})\b/);
  let time: string | null = null;
  const hit = en ?? ro;
  if (hit?.[1]) {
    const [hh = '0', mm] = hit[1].replace('.', ':').split(':');
    const pm = !!en && /pm/i.test(en[2] ?? '') && +hh < 12;
    time = lang === 'en' && en ? en[0].toUpperCase().replace(/\s?(AM|PM)/, ' $1') : `${pm ? +hh + 12 : +hh}:${mm ?? '00'}`;
  }
  const lowMot = /no motivation|didn'?t want|didn'?t feel like|tired|exhausted|lazy|almost (didn'?t|stayed|turned|skipped)|n-?aveam (deloc )?chef|fără chef|fara chef|fără (pic de )?motivație|fara (pic de )?motivatie|nu voiam|nu vroiam|obosit|leneș|lenes|aproape (am |că |ca )?(renunțat|renuntat|oprit|rămas|ramas|sărit|sarit)/i.test(t);
  const sentences = String(st.story || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean)
    .map((s) => s.replace(/^(these|this|the) (pictures?|photos?|images?) (were|was) taken\s*/i, '').replace(/^I want to (communicate|say|show) that\s*/i, '')
      .replace(/^(pozele|fotografiile|imaginile|poza|fotografia)( de aici)? (sunt|au fost făcute|au fost facute|e|este|a fost făcută|a fost facuta)( de)?\s*/i, '')
      .replace(/^vreau să (transmit|spun|arăt)( că)?\s*/i, '').replace(/^vreau sa (transmit|spun|arat)( ca)?\s*/i, '').trim())
    .filter(Boolean).map(cap);
  const message = st.message || sentences.find((s) => /doesn'?t|sometimes|you just|it'?s not|the point|nu vine|uneori|pur și simplu|pur si simplu|nu e |nu este|ideea/i.test(s)) || sentences[sentences.length - 1] || '';
  const a = (field: string) => L(`ai.act.${act}.${field}`);
  return { act, a, time, lowMot, sentences, message: message.replace(/\.$/, ''), emotion: st.emotion || '' };
}

const audienceNoun = (p: Project): 'mom' | 'woman' | 'guy' | 'person' => {
  const t = `${p.audience.ideal ?? ''} ${p.audience.gender ?? ''}`;
  if (/moms?|mothers?|mame|mămici|mamici|mamele/i.test(t)) return 'mom';
  if (/wom[ae]n|femei|femeile/i.test(t)) return 'woman';
  if (/\bmen\b|dads?|bărbați|barbati|tați|tati/i.test(t)) return 'guy';
  return 'person';
};

/* ---------- image analysis ---------- */

export function mockImageAnalysis(input: JobInput<'image_analysis'>, lang: Lang): JobResult<'image_analysis'> {
  const { L } = makeL(lang);
  return {
    images: input.media.map((m, i) => ({
      mediaId: m.mediaId, summary: L('ai.photo.summary', { i: i + 1 }), subjects: [L('ai.photo.subject', { i: i + 1 })],
      brightness: 'mid', tone: 'neutral', calmArea: 'bottom', cautions: [L('ai.photo.caution')],
    })),
    suggestedOrder: input.media.map((m) => m.mediaId),
  };
}

/* ---------- angles ---------- */

type Angle = JobResult<'angles'>['angles'][number];

export function mockAngles(input: JobInput<'angles'>, lang: Lang): JobResult<'angles'> {
  const { L } = makeL(lang);
  const d = readStory(input.story, lang);
  const p = input.project;
  const r = role(p);
  const noun = audienceNoun(p);
  const prob = short(p.audience.problems ?? '', 70);
  const when = d.time ?? L('ai.beforeSunrise');
  const base = (x: Omit<Angle, 'weak' | 'better' | 'betterId' | 'repeat'>): Angle => ({ ...x, weak: false, better: '', betterId: '', repeat: '' });
  const list: Angle[] = [
    base({ id: 'story', approach: 'storytelling', objective: 'trust', name: L('ai.angle.story.name'),
      line: d.lowMot ? L('ai.angle.story.lineLow', { time: when }) : L('ai.angle.story.line', { time: when, one: d.a('one') }), why: L('ai.angle.story.why') }),
    base({ id: 'relatable', approach: 'vulnerability', objective: 'engagement', name: L(r === 'mom' ? 'ai.angle.relatable.nameMom' : 'ai.angle.relatable.name'),
      line: L(r === 'mom' ? 'ai.angle.relatable.lineMom' : 'ai.angle.relatable.line'), why: prob ? L('ai.angle.relatable.whyProb', { prob }) : L('ai.angle.relatable.why') }),
    base({ id: 'humour', approach: 'humour', objective: 'attention', name: L('ai.angle.humour.name'),
      line: L('ai.angle.humour.line', { time: d.time ?? L('ai.defaultTime'), tally: d.a('tally') }), why: L('ai.angle.humour.why') }),
    base({ id: 'community', approach: 'community', objective: 'engagement', name: L('ai.angle.community.name'),
      line: L('ai.angle.community.line', { who: L(`ai.noun.${noun}`), pron: L(`ai.pron.${noun}`) }), why: L('ai.angle.community.why') }),
    base({ id: 'education', approach: 'education', objective: 'followers', name: L('ai.angle.education.name'),
      line: L('ai.angle.education.line', { verb: d.a('verb') }), why: L('ai.angle.education.why') }),
  ];
  for (const a of list) {
    const prev = input.recent.find((x) => x.approach === a.approach);
    if (prev) a.repeat = L('ai.angle.repeatShort', { title: short(prev.title, 40) });
  }
  /* Rotate so the same kind of angle is not always first. */
  const shift = input.recent.length % list.length;
  const ordered = [...list.slice(shift), ...list.slice(0, shift)];
  const weak: Angle = { id: 'quote', approach: 'motivation', objective: 'attention', weak: true, name: L('ai.angle.quote.name'),
    line: L('ai.angle.quote.line'), why: L('ai.angle.quote.why'), better: L('ai.angle.quote.betterWhy'), betterId: 'story', repeat: '' };
  ordered.splice(3, 0, weak);
  if (input.story.story.trim().length < 80) {
    ordered.unshift({ id: 'thin', approach: 'storytelling', objective: 'trust', weak: true, name: L('ai.angle.thin.name'), line: L('ai.angle.thin.line'), why: L('ai.angle.thin.why'), better: '', betterId: '', repeat: '' });
  }
  return { angles: ordered };
}

/* ---------- generated content ---------- */

export function slideRoles(n: number): JobResult<'generate'>['slides'][number]['role'][] {
  if (n <= 1) return ['hook'];
  if (n === 2) return ['hook', 'cta'];
  if (n === 3) return ['hook', 'payoff', 'cta'];
  if (n === 4) return ['hook', 'context', 'payoff', 'cta'];
  return ['hook', 'context', ...Array.from({ length: n - 4 }, () => 'development' as const), 'payoff', 'cta'];
}

const HOOK_TYPE: Record<string, JobResult<'generate'>['hooks'][number]['type']> = {
  storytelling: 'story', vulnerability: 'recognition', humour: 'humour', community: 'recognition', education: 'insight', entertainment: 'humour', motivation: 'emotion',
};

export function mockGenerate(input: JobInput<'generate'>, lang: Lang): JobResult<'generate'> {
  const { L, list } = makeL(lang);
  const d = readStory(input.story, lang);
  const p = input.project;
  const r = role(p);
  const noun = audienceNoun(p);
  const highlight = (text: string, key: string) => { const pat = L(key); return pat ? text.replace(new RegExp(`(${pat})`, 'iu'), '*$1*') : text; };
  const time = d.time ?? L('ai.defaultTime');
  const angle = input.angle;
  const hooks: JobResult<'generate'>['hooks'] = [
    { text: angle.line, type: HOOK_TYPE[angle.approach] ?? 'story', why: L('ai.hook.asIs') },
    { text: L('ai.hook.h2', { time, place: d.a('place'), to: d.a('to') }), type: 'curiosity', why: L('ai.hook.h2why') },
    { text: L('ai.hook.h3'), type: 'curiosity', why: L('ai.hook.h3why') },
    { text: L('ai.hook.h4', { theNoun: cap(d.a('the')) }), type: 'recognition', why: L('ai.hook.h4why') },
    { text: L(d.time ? 'ai.hook.h5time' : 'ai.hook.h5', { time: d.time ?? '', the: d.a('the') }), type: 'emotion', why: L('ai.hook.h5why') },
    { text: d.message ? endStop(short((d.message.match(/^[^.!?…]+[.!?…]/u) ?? [d.message])[0]!, 80)) : L('ai.hook.h6'), type: 'insight', why: L('ai.hook.h6why') },
  ];
  if (r === 'mom') hooks.push({ text: L('ai.hook.mom'), type: 'recognition', why: L('ai.hook.momWhy') });
  const seen = new Set<string>();
  const unique = hooks.filter((h) => { const k = h.text.toLowerCase(); if (!h.text || seen.has(k)) return false; seen.add(k); return true; });
  while (unique.length < 5) unique.push({ text: `${L('ai.hook.h3')} (${unique.length + 1})`, type: 'curiosity', why: L('ai.hook.h3why') });

  const rs = slideRoles(input.media.length);
  const s = d.sentences;
  const dev = s.filter((x) => !/^(this morning|today|azi|astăzi|astazi|azi-dimineață|azi-dimineata|în dimineața asta|in dimineata asta)/i.test(x));
  let devIdx = 0;
  const ctaQ = L(r === 'mom' ? 'ai.ctaQMom' : 'ai.ctaQ');
  const used = new Set<string>();
  const slides = input.media.map((m, i) => {
    const role2 = rs[i]!;
    let heading = '', body = '';
    if (role2 === 'hook') heading = unique[0]!.text;
    else if (role2 === 'context') { heading = d.time ? `${d.time}. ${cap(d.a('place'))}.` : L('ai.slide.thisMorning'); body = short(s[0] || input.story.happened, 120); }
    else if (role2 === 'development') {
      const pick = dev.find((x, j) => j >= devIdx && /motivation|didn|tired|anyway|almost|chef|motivați|motivati|obosit|oricum|totuși|totusi|aproape/i.test(x)) ?? dev[devIdx] ?? input.story.happened ?? '';
      devIdx = dev.indexOf(pick) + 1;
      heading = L(devIdx <= 2 ? 'ai.slide.honestly' : 'ai.slide.andThen'); body = short(pick, 120);
    } else if (role2 === 'payoff') {
      const parts = String(d.message || '').split(/(?<=[.!?])\s+/);
      heading = highlight(short(parts[0] || L('ai.slide.itCounted'), 70), 'ai.hl.payoff'); body = short(parts.slice(1).join(' '), 110);
      if (body && !/[.!?…]$/.test(body)) body += '.';
    } else { heading = short(ctaQ, 120); body = L('ai.slide.ctaBody'); }
    /* Never the same heading twice (long stories give several development slides). */
    if (used.has(heading.toLowerCase())) { heading = short(body || s[i] || `${L('ai.slide.andThen')} ${i + 1}`, 70); body = ''; }
    if (used.has(heading.toLowerCase())) heading = `${heading} (${i + 1})`;
    used.add(heading.toLowerCase());
    return { mediaId: m.mediaId, role: role2, heading: heading.slice(0, 300), body: body.slice(0, 600) };
  });
  if (slides[0] && rs[0] === 'hook') slides[0].heading = highlight(unique[0]!.text, 'ai.hl.hook');

  const story = d.sentences.join(' ');
  const msg = d.message ? d.message + '.' : '';
  const captions: JobResult<'generate'>['captions'] = [
    { kind: 'short', text: L('ai.cap.shortText', { time: d.time ?? L('ai.early'), message: msg, cta: ctaQ }) },
    { kind: 'story', text: L('ai.cap.storyText', { story, feeling: d.emotion ? L('ai.cap.feeling', { x: d.emotion.toLowerCase() }) : '', cta: ctaQ }).replace(/\n\n\n+/g, '\n\n') },
    { kind: 'community', text: L('ai.cap.communityText', { who: L(`ai.noun.${noun}`), message: msg }).replace(/ +\n/g, '\n') },
  ];
  const ps = pillars(p, lang);
  const ctas: JobResult<'generate'>['ctas'] = [
    { type: 'question', text: ctaQ },
    { type: 'share', text: L('ai.cta.shareText') },
    { type: 'save', text: L('ai.cta.saveText') },
    { type: 'friend', text: L('ai.cta.friendText') },
    { type: 'follow', text: L('ai.cta.followText', { what: ps[0]?.name.toLowerCase() || L('ai.cta.followDefault') }) },
  ];
  const hashtags = [...list(`ai.tags.${d.act}`), ...list(r === 'mom' ? 'ai.tags.mom' : 'ai.tags.general')].filter((x, i, a) => a.indexOf(x) === i).slice(0, 5);
  const keywords = [L('ai.kw.noun', { noun: d.a('noun') }), L('ai.kw.showUp'), L(r === 'mom' ? 'ai.kw.mom' : 'ai.kw.fitness'), L('ai.kw.morning')];
  return { hooks: unique.slice(0, 8), slides, captions, ctas, hashtags, keywords };
}
