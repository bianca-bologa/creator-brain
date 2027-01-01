/* AI_MODE=mock for reels: hooks and descriptions composed from the reel's own inputs (topic, video notes, audience,
   tone, goal), in Romanian (without diacritics) or English. Each batch skips what the reel already has ("avoid"), so
   "Generate more" and "Regenerate" give new items. Clearly sample text: the app labels mock results. */
import { REEL_LIMITS, type JobInput, type JobResult, type Lang, type ReelBrief } from './contract.ts';

type HookType = JobResult<'reel_hooks'>['hooks'][number]['type'];
const key = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** The topic as a short phrase for templates: the first clause, at most about 60 characters, cut at a word. */
export function shortTopic(topic: string): string {
  const first = topic.replace(/\s+/g, ' ').trim().split(/[.!?;\n]/)[0]!.trim();
  if (first.length <= 60) return first.replace(/[,:\s]+$/, '');
  const cut = first.slice(0, 60);
  return cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60).replace(/[,:\s]+$/, '');
}

const HOOKS: Record<Lang, [HookType, string, string][]> = {
  ro: [
    ['curiosity', 'Nimeni nu-ti spune asta despre {t}', 'Stai pana la final, partea a doua e cea care conteaza.'],
    ['recognition', 'Daca si tu ai incercat {t} si n-a mers, uita-te aici', ''],
    ['contrast', '{t}: ce credeam vs ce s-a intamplat de fapt', 'Spoiler: n-a fost deloc cum ma asteptam.'],
    ['question', 'Tu ai face asta? ({t})', ''],
    ['story', 'Ziua in care am zis da la {t}', 'Totul a inceput cu o decizie luata in 5 secunde.'],
    ['insight', '3 lucruri pe care le-am invatat din {t}', ''],
    ['humour', 'POV: ti-ai propus {t} si realitatea are alte planuri', ''],
    ['emotion', 'N-am crezut ca {t} o sa ma atinga asa', 'Am filmat asta fara sa stiu ce o sa simt.'],
    ['curiosity', 'Greseala pe care o fac toti la {t}', ''],
    ['recognition', 'Pentru cine amana {t} de luni bune', 'Da, si eu am fost acolo.'],
    ['insight', '{t}, explicat in 30 de secunde', ''],
    ['contrast', 'Prima incercare vs a zecea: {t}', ''],
    ['question', 'Cat de greu poate fi {t}? Hai sa vedem', ''],
    ['story', 'Am filmat tot, inclusiv partea pe care voiam s-o tai: {t}', ''],
    ['humour', 'Eu, incercand {t} fara niciun plan', 'Nu faceti asta acasa. Sau faceti, dar filmati.'],
    ['emotion', 'Asta e {t} fara filtru', ''],
  ],
  en: [
    ['curiosity', 'Nobody tells you this about {t}', 'Stay to the end, the second part is the one that matters.'],
    ['recognition', 'If you tried {t} and it did not work, watch this', ''],
    ['contrast', '{t}: what I expected vs what actually happened', 'Spoiler: it was nothing like I thought.'],
    ['question', 'Would you do this? ({t})', ''],
    ['story', 'The day I said yes to {t}', 'It all started with a five-second decision.'],
    ['insight', '3 things {t} taught me', ''],
    ['humour', 'POV: you planned {t} and real life had other ideas', ''],
    ['emotion', 'I did not expect {t} to hit me like this', 'I filmed this without knowing how I would feel.'],
    ['curiosity', 'The mistake everyone makes with {t}', ''],
    ['recognition', 'For everyone who keeps putting off {t}', 'Yes, I was there too.'],
    ['insight', '{t}, explained in 30 seconds', ''],
    ['contrast', 'First try vs tenth try: {t}', ''],
    ['question', 'How hard can {t} be? Let us find out', ''],
    ['story', 'I filmed everything, even the bit I wanted to cut: {t}', ''],
    ['humour', 'Me, attempting {t} with zero plan', 'Do not try this at home. Or do, but film it.'],
    ['emotion', 'This is {t}, unfiltered', ''],
  ],
};

const FUNNY: HookType[] = ['humour', 'contrast', 'question'];
const SERIOUS: HookType[] = ['insight', 'recognition', 'curiosity'];

/** Candidate order: hooks that suit the chosen tones first, then the rest. */
function ordered(lang: Lang, tones: ReelBrief['tones']) {
  const pool = HOOKS[lang];
  const prefer = new Set<HookType>([
    ...(tones.includes('funny') || tones.includes('relaxed') ? FUNNY : []),
    ...(tones.includes('educational') || tones.includes('direct') ? SERIOUS : []),
    ...(tones.includes('emotional') || tones.includes('inspirational') ? (['emotion', 'story'] as HookType[]) : []),
  ]);
  return [...pool.filter((h) => prefer.has(h[0])), ...pool.filter((h) => !prefer.has(h[0]))];
}

export function mockReelHooks(input: JobInput<'reel_hooks'>, lang: Lang): JobResult<'reel_hooks'> {
  const t = shortTopic(input.reel.topic);
  const seen = new Set([...input.avoid, ...(input.replace ? [input.replace.text] : [])].map(key));
  const out: JobResult<'reel_hooks'>['hooks'] = [];
  const pool = ordered(lang, input.reel.tones);
  for (let round = 0; out.length < input.count && round < 4; round++) {
    for (const [type, tpl, spoken] of pool) {
      if (out.length >= input.count) break;
      const base = tpl.replace('{t}', t);
      const text = (round ? `${base} (${round + 1})` : base).slice(0, 150);
      if (seen.has(key(text))) continue;
      seen.add(key(text));
      out.push({ text, spoken, type });
    }
  }
  return { hooks: out };
}

const CTA: Record<Lang, Record<ReelBrief['goal'], string>> = {
  ro: {
    none: '', follow: 'Urmareste-ma pentru partea a doua.', save: 'Salveaza reel-ul ca sa-l ai cand iti trebuie.',
    comment: 'Scrie-mi in comentarii cum ai face tu.', link: 'Detaliile complete sunt la link in bio.', buy: 'Il gasesti la link in bio, cu toate detaliile.',
  },
  en: {
    none: '', follow: 'Follow for part two.', save: 'Save this so you have it when you need it.',
    comment: 'Tell me in the comments how you would do it.', link: 'Full details at the link in bio.', buy: 'You will find it at the link in bio, with all the details.',
  },
};

const DESCRIPTIONS: Record<Lang, ((b: { t: string; notes: string; audience: string }) => string)[]> = {
  ro: [
    ({ t, notes }) => `${t}. Fara filtre, fara scenariu.\n\n${notes ? `${notes}\n\n` : ''}Asta e partea pe care n-o vezi de obicei.`,
    ({ t, audience }) => `Pentru ${audience || 'cine are nevoie de asta azi'}: ${t}.\n\nAm incercat, am gresit, am luat-o de la capat. Ce a functionat pana la urma e in video.`,
    ({ t }) => `3 lucruri despre ${t}:\n1. Nu trebuie sa fie perfect.\n2. Primul pas e cel mai greu.\n3. Merita sa-l filmezi, o sa-ti multumesti mai tarziu.`,
    ({ t, notes }) => `Recunosc: nu credeam ca ${t} o sa iasa asa.\n\n${notes || 'Am lasat camera sa mearga si a iesit ceva adevarat.'}`,
    ({ t }) => `Intrebare sincera: tu cum ai face ${t}?\n\nEu am ales varianta din video. Nu e singura, dar e a mea.`,
    ({ t }) => `Salveaza asta pentru ziua in care iti spui ca ${t} nu e pentru tine.`,
  ],
  en: [
    ({ t, notes }) => `${t}. No filters, no script.\n\n${notes ? `${notes}\n\n` : ''}This is the part you usually do not see.`,
    ({ t, audience }) => `For ${audience || 'anyone who needs this today'}: ${t}.\n\nI tried, I got it wrong, I started again. What finally worked is in the video.`,
    ({ t }) => `3 things about ${t}:\n1. It does not have to be perfect.\n2. The first step is the hardest.\n3. Film it. You will thank yourself later.`,
    ({ t, notes }) => `Honestly, I did not think ${t} would turn out like this.\n\n${notes || 'I just let the camera roll and something real came out.'}`,
    ({ t }) => `Honest question: how would you do ${t}?\n\nI went with the version in the video. It is not the only one, but it is mine.`,
    ({ t }) => `Save this for the day you tell yourself ${t} is not for you.`,
  ],
};

function hashtags(topic: string, lang: Lang): string[] {
  const words = topic.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4);
  const tags = [words.slice(0, 2).join(''), ...words.slice(0, 3)].filter(Boolean).map((w) => `#${w}`);
  return [...new Set([...tags, lang === 'ro' ? '#reelsromania' : '#reels', lang === 'ro' ? '#creatoriromani' : '#creatorlife'])].slice(0, 6);
}

export function mockReelDescriptions(input: JobInput<'reel_descriptions'>, lang: Lang): JobResult<'reel_descriptions'> {
  const b = { t: shortTopic(input.reel.topic), notes: input.reel.videoNotes.trim().slice(0, 600), audience: input.reel.audience.trim().slice(0, 120) };
  const start = (s: string) => key(s).slice(0, 300);
  const seen = new Set([...input.avoid, ...(input.replace ? [input.replace.text] : [])].map(start));
  const cta = CTA[lang][input.reel.goal];
  const out: JobResult<'reel_descriptions'>['descriptions'] = [];
  for (let round = 0; out.length < input.count && round < 4; round++) {
    for (const make of DESCRIPTIONS[lang]) {
      if (out.length >= input.count) break;
      const text = (round ? `(${round + 1}) ${make(b)}` : make(b)).slice(0, REEL_LIMITS.description);
      if (seen.has(start(text))) continue;
      seen.add(start(text));
      out.push({ text, cta, hashtags: hashtags(input.reel.topic, lang) });
    }
  }
  return { descriptions: out };
}
