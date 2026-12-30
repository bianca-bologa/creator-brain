/* AI_MODE=mock: sample results that satisfy the contract, so the whole flow can be tested without using the Claude
   subscription. The envelope says mode "mock" and the app labels it. Romanian samples are written without diacritics.
   Follow-ups and the strategy are composed from the creator's answers (mockStrategy.ts, ported from the prototype). */
import { INPUT_SCHEMAS, type JobInput, type JobKind, type Lang } from './contract.ts';
import { mockFollowups, mockStrategy } from './mockStrategy.ts';

const T = {
  ro: {
    photo: 'Fotografie de proba: lumina calda, un loc linistit pentru text jos.', subject: 'persoana',
    angle: ['Povestea sincera', 'Recunoastere', 'Umor', 'Comunitate', 'Citat motivational'], line: 'Ora 6. Zero chef. Am mers oricum.',
    angleWhy: 'Rezultat simulat: arata cum vor arata unghiurile.', better: 'Spune povestea concreta in loc de un citat general.',
    hook: (i: number) => `[Simulat] Deschiderea ${i}`, hookWhy: 'Exemplu de deschidere.',
    heading: (i: number) => `[Simulat] Slide-ul ${i}`, slideBody: 'Text scurt de proba.',
    cap: { short: 'Descriere scurta de proba.', story: 'Descriere de proba care spune povestea.', community: 'Descriere de proba care invita comunitatea sa raspunda.' },
    cta: 'Tu cum faci asta?', tags: ['#creatorbrain', '#simulat'], kw: ['simulat', 'proba'],
  },
  en: {
    photo: 'Sample photo: warm light, a calm area for text at the bottom.', subject: 'person',
    angle: ['Honest story', 'Recognition', 'Humour', 'Community', 'Motivational quote'], line: '6 AM. No motivation. Went anyway.',
    angleWhy: 'Mock result: shows what angles will look like.', better: 'Tell the concrete story instead of a general quote.',
    hook: (i: number) => `[Mock] Hook ${i}`, hookWhy: 'Sample hook.',
    heading: (i: number) => `[Mock] Slide ${i}`, slideBody: 'Short sample text.',
    cap: { short: 'Short sample caption.', story: 'Sample caption that tells the story.', community: 'Sample caption that invites the community to answer.' },
    cta: 'How do you do this?', tags: ['#creatorbrain', '#mock'], kw: ['mock', 'sample'],
  },
};

const APPROACH = ['storytelling', 'vulnerability', 'humour', 'community', 'motivation'] as const;
const OBJECTIVE = ['trust', 'engagement', 'attention', 'engagement', 'attention'] as const;
const roles = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? 'hook' : i === n - 1 ? 'cta' : i === 1 ? 'context' : i === n - 2 ? 'payoff' : 'development'));

export function mockResult(kind: JobKind, input: unknown, lang: Lang): Record<string, unknown> {
  const t = T[lang];
  switch (kind) {
    case 'followups':
      return mockFollowups(INPUT_SCHEMAS.followups.parse(input), lang);
    case 'strategy':
      return mockStrategy(INPUT_SCHEMAS.strategy.parse(input), lang);
    case 'image_analysis': {
      const { media } = input as JobInput<'image_analysis'>;
      return { images: media.map((m) => ({ mediaId: m.mediaId, summary: t.photo, subjects: [t.subject], brightness: 'mid', tone: 'warm', calmArea: 'bottom', cautions: [] })) };
    }
    case 'angles':
      return { angles: t.angle.map((name, i) => ({ id: `mock-${i + 1}`, name, approach: APPROACH[i], objective: OBJECTIVE[i], line: t.line, why: t.angleWhy, weak: i === 4, better: i === 4 ? t.better : '' })) };
    case 'generate': {
      const { media } = input as JobInput<'generate'>;
      const rs = roles(media.length);
      return {
        hooks: [1, 2, 3, 4, 5].map((i) => ({ text: t.hook(i), type: 'curiosity', why: t.hookWhy })),
        slides: media.map((m, i) => ({ mediaId: m.mediaId, role: rs[i], heading: t.heading(i + 1), body: t.slideBody })),
        captions: (['short', 'story', 'community'] as const).map((kind2) => ({ kind: kind2, text: t.cap[kind2] })),
        ctas: (['question', 'save', 'share'] as const).map((type) => ({ type, text: t.cta })),
        hashtags: t.tags,
        keywords: t.kw,
      };
    }
  }
}
