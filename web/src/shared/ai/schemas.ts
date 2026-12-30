/* The AI contract shared by the web app (which enqueues jobs and reads results) and the worker (which runs the model).
   One input schema and one result schema per job kind. The worker turns the result schemas into JSON Schema for
   `claude -p --json-schema`, and both sides validate with the same zod schemas. Mirrors prototype/js/ai.js.
   Keep this module free of path aliases and Node/browser APIs: the worker imports it directly. */
import { z } from 'zod';

/* No eval-compiled parsers: this module also reaches the browser (strategy and onboarding screens), where zod's
   `Function('')` feature probe is a script-src violation under the production CSP. */
z.config({ jitless: true });

export const LANGS = ['ro', 'en'] as const;
export const Lang = z.enum(LANGS);
export type Lang = z.infer<typeof Lang>;

export const JOB_KINDS = ['strategy', 'followups', 'image_analysis', 'angles', 'generate'] as const;
export const JobKind = z.enum(JOB_KINDS);
export type JobKind = z.infer<typeof JobKind>;

export const JOB_STATUSES = ['queued', 'running', 'done', 'error'] as const;
export const JobStatus = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof JobStatus>;

const text = (max: number) => z.string().max(max);
const answers = z.record(z.string().max(60), text(4000));

export const PLATFORMS = ['instagram', 'tiktok', 'youtube', 'facebook', 'linkedin'] as const;
export const FORMATS = ['ig-post', 'ig-carousel', 'ig-story', 'ig-reel', 'tiktok', 'yt-short'] as const;
export const STRATEGY_SECTIONS = [
  'positioning', 'uvp', 'audience', 'personas', 'pillars', 'formats', 'frequency', 'community',
  'growth', 'partnerships', 'monetisation', 'tone', 'series', 'experiments',
] as const;
export const APPROACHES = ['storytelling', 'vulnerability', 'humour', 'community', 'education', 'entertainment', 'motivation'] as const;
export const OBJECTIVES = ['attention', 'engagement', 'trust', 'followers', 'monetisation'] as const;
export const SLIDE_ROLES = ['hook', 'context', 'development', 'payoff', 'cta'] as const;
export const CAPTION_KINDS = ['short', 'story', 'community'] as const;
export const CTA_TYPES = ['question', 'share', 'save', 'friend', 'follow'] as const;

/* ---------- shared input pieces ---------- */

export const ProjectContext = z.object({
  info: z.object({
    name: text(120),
    creatorName: text(120),
    platform: z.enum(PLATFORMS),
    followers: z.number().int().min(0).nullable(),
    country: text(80),
    primaryLanguage: text(80),
    accountStatus: z.enum(['new', 'growing', 'established']),
  }),
  profile: answers,
  audience: answers,
  objectives: answers,
  extra: text(8000),
  followupAnswers: z.array(z.object({ question: text(400), answer: text(2000) })).max(5).default([]),
});
export type ProjectContext = z.infer<typeof ProjectContext>;

const StrategySummary = z.partialRecord(z.enum(STRATEGY_SECTIONS), text(6000)).describe('Approved strategy, section id to text');

export const MediaRef = z.object({
  mediaId: z.uuid(),
  storagePath: z.string().max(400),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
});
export type MediaRef = z.infer<typeof MediaRef>;

const Story = z.object({
  story: text(6000), happened: text(2000).default(''), emotion: text(500).default(''), message: text(1000).default(''),
  reaction: text(500).default(''), particular: text(2000).default(''), instructions: text(2000).default(''),
});

/* ---------- inputs ---------- */

export const FollowupsInput = z.object({ project: ProjectContext });
export const StrategyInput = z.object({
  project: ProjectContext,
  /** The day the strategy is written (YYYY-MM-DD), so target dates can be turned into months. */
  today: z.iso.date().optional(),
});
export const ImageAnalysisInput = z.object({ media: z.array(MediaRef).min(1).max(10) });
export const AnglesInput = z.object({
  project: ProjectContext,
  strategy: StrategySummary.nullable(),
  format: z.enum(FORMATS),
  story: Story,
  imageSummaries: z.array(text(400)).max(10).default([]),
  recent: z.array(z.object({ title: text(160), approach: text(40) })).max(10).default([]),
});
export const GenerateInput = z.object({
  project: ProjectContext,
  strategy: StrategySummary.nullable(),
  format: z.enum(FORMATS),
  story: Story,
  angle: z.object({ name: text(120), approach: text(40), objective: text(40), line: text(400) }),
  lookName: text(80).nullable(),
  media: z.array(MediaRef).max(10),
  imageSummaries: z.array(z.object({ mediaId: z.uuid(), summary: text(400) })).max(10).default([]),
});

/* ---------- results (also the JSON Schema the model must answer with) ---------- */

export const FollowupsResult = z.object({
  questions: z.array(z.object({
    id: text(40).describe('Short stable id in English, for example "refuse", "problems", "goal", "style", "time"'),
    question: text(300).describe('One focused question, in the job language, about important missing information'),
  })).min(1).max(3),
});

/* What each strategy section must contain (prd.md section 3, step 6). Also sent to the model as field descriptions. */
export const STRATEGY_SECTION_GUIDE: Record<(typeof STRATEGY_SECTIONS)[number], string> = {
  positioning: 'Creator positioning: who this creator is for whom, in one or two specific sentences, plus a one-line positioning statement',
  uvp: 'Unique value proposition: what followers get here that they do not get elsewhere, tied to the creator\'s values',
  audience: 'Target audience profile. "said": the audience facts the creator gave, one per line. "hypothesis": likely segments and characteristics the AI infers',
  personas: 'Two or three audience personas (bold name, what they want, what they respond to). Mark them as hypotheses',
  pillars: 'Content pillars: one line per pillar with its share of posts and why it fits this creator',
  formats: 'Recommended content formats and what each format is for (reach, saves, closeness)',
  frequency: 'Recommended publishing frequency that the creator can sustain',
  community: 'Community-building strategy: rituals, questions, replies, recurring community moments',
  growth: 'Follower growth strategy. "said": the follower target and date. Body: growth arithmetic when numbers are given. "hypothesis": assumptions and dependencies',
  partnerships: 'Brand partnership strategy: brands and industries named, what to build before pitching, where to start',
  monetisation: 'Monetisation roadmap in stages, the income target assessed honestly, and an explicit statement that nothing is guaranteed. "hypothesis": what the stage thresholds depend on',
  tone: 'Tone of voice: do and don\'t, grounded in the creator\'s own communication style and personality',
  series: 'Recurring content themes and series, one per line, linked to the pillars',
  experiments: 'Three or four concrete content experiments, with what to compare and how to read the result',
};

const Section = (k: (typeof STRATEGY_SECTIONS)[number]) => z.object({
  body: text(4000).describe('The section text in the job language. Short paragraphs; **bold** allowed; new lines separate items'),
  said: text(2000).describe('Only what the creator stated themselves, restated briefly; empty string if nothing'),
  hypothesis: text(2000).describe('AI hypotheses, assumptions or dependencies, kept apart from facts; empty string if none'),
}).describe(STRATEGY_SECTION_GUIDE[k]);
type SectionSchema = ReturnType<typeof Section>;
export const StrategyResult = z.object({
  sections: z.object(Object.fromEntries(STRATEGY_SECTIONS.map((k) => [k, Section(k)])) as Record<(typeof STRATEGY_SECTIONS)[number], SectionSchema>),
  pillars: z.array(z.object({
    name: text(80).describe('Pillar name, specific to this creator'),
    share: z.number().int().min(0).max(100).describe('Share of posts in percent; all shares add up to 100'),
    why: text(400).describe('Why this pillar fits this creator and audience'),
    series: text(200).describe('A recurring series for this pillar'),
    ideas: z.array(text(200)).min(1).max(5).describe('Concrete post ideas'),
  })).min(2).max(5),
});
export type StrategyResult = z.infer<typeof StrategyResult>;

export const ImageAnalysisResult = z.object({
  images: z.array(z.object({
    mediaId: z.uuid(),
    summary: text(300).describe('One sentence: what is in the photo and its mood'),
    subjects: z.array(text(60)).max(6),
    brightness: z.enum(['bright', 'mid', 'dark']),
    tone: z.enum(['warm', 'cool', 'neutral', 'green']),
    calmArea: z.enum(['top', 'center', 'bottom']).describe('Calmest area for overlay text'),
    cautions: z.array(text(200)).max(4).describe('For example faces or text where overlay text should not go'),
  })).min(1).max(10),
});

export const AnglesResult = z.object({
  angles: z.array(z.object({
    id: text(40),
    name: text(120),
    approach: z.enum(APPROACHES),
    objective: z.enum(OBJECTIVES),
    line: text(300).describe('Sample opening line in the creator voice'),
    why: text(400),
    weak: z.boolean().describe('True for an idea the AI challenges as weak or repetitive'),
    better: text(400).describe('For a weak idea: the stronger alternative; otherwise empty'),
  })).min(4).max(7),
});

export const GenerateResult = z.object({
  hooks: z.array(z.object({ text: text(300), type: text(40), why: text(300) })).min(5).max(8),
  slides: z.array(z.object({ mediaId: z.uuid(), role: z.enum(SLIDE_ROLES), heading: text(300), body: text(600) })).max(10),
  captions: z.array(z.object({ kind: z.enum(CAPTION_KINDS), text: text(2200) })).length(3),
  ctas: z.array(z.object({ type: z.enum(CTA_TYPES), text: text(300) })).min(3).max(5),
  hashtags: z.array(text(60)).max(8),
  keywords: z.array(text(60)).max(8),
});

export const INPUT_SCHEMAS = {
  strategy: StrategyInput,
  followups: FollowupsInput,
  image_analysis: ImageAnalysisInput,
  angles: AnglesInput,
  generate: GenerateInput,
} as const;

export const RESULT_SCHEMAS = {
  strategy: StrategyResult,
  followups: FollowupsResult,
  image_analysis: ImageAnalysisResult,
  angles: AnglesResult,
  generate: GenerateResult,
} as const;

export type JobInput<K extends JobKind> = z.infer<(typeof INPUT_SCHEMAS)[K]>;
export type JobResult<K extends JobKind> = z.infer<(typeof RESULT_SCHEMAS)[K]>;

/** Wraps every result so the UI can label mock output. */
export const ResultEnvelope = z.object({
  mode: z.enum(['mock', 'claude']),
  model: z.string().max(80).nullable(),
  lang: Lang,
  data: z.record(z.string(), z.unknown()),
});
export type ResultEnvelope = z.infer<typeof ResultEnvelope>;

/** JSON Schema for the model's structured output. */
export const resultJsonSchema = (kind: JobKind): Record<string, unknown> => {
  const s = z.toJSONSchema(RESULT_SCHEMAS[kind], { target: 'draft-7', io: 'output' }) as Record<string, unknown>;
  delete s.$schema;
  return s;
};

/** Images the model accepts; HEIC must be converted before upload. */
export const MODEL_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
