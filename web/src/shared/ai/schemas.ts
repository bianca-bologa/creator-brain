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

export const JOB_KINDS = ['strategy', 'followups', 'image_analysis', 'angles', 'generate', 'reel_hooks', 'reel_descriptions'] as const;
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

/** A photo the model sees, by media id. Storage paths are not part of any input: the worker reads them from the job
    owner's media rows and checks them (worker/src/jobInput.ts), so a job can never name a file. */
export const MediaRef = z.object({
  mediaId: z.uuid(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
}).strict();
export type MediaRef = z.infer<typeof MediaRef>;

const Story = z.object({
  story: text(6000), happened: text(2000).default(''), emotion: text(500).default(''), message: text(1000).default(''),
  reaction: text(500).default(''), particular: text(2000).default(''), instructions: text(2000).default(''),
});

/* ---------- inputs ----------
   The worker builds these from the job owner's rows (worker/src/jobInput.ts); the app only enqueues kind and ids. */

export const FollowupsInput = z.object({ project: ProjectContext });
export const StrategyInput = z.object({
  project: ProjectContext,
  /** The day the strategy is written (YYYY-MM-DD), so target dates can be turned into months. */
  today: z.iso.date().optional(),
});
export const ImageAnalysisInput = z.object({ media: z.array(MediaRef).min(1).max(10) });

/** What generate learns about each photo from the image analysis (when it ran). */
const PhotoNote = z.object({
  mediaId: z.uuid(),
  summary: text(400),
  calmArea: z.enum(['top', 'center', 'bottom']).optional(),
  cautions: z.array(text(200)).max(4).default([]),
});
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
  angle: z.object({ name: text(120), approach: text(40), objective: text(40), line: text(400), why: text(400).default('') }),
  lookName: text(80).nullable(),
  /** The photos in slide order: one slide per photo. */
  media: z.array(MediaRef).min(1).max(10),
  imageSummaries: z.array(PhotoNote).max(10).default([]),
  /** Number of videos the creator also uploaded (kept for a later phase; never slides). */
  videos: z.number().int().min(0).max(10).default(0),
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
  })).min(1).max(10).describe('Exactly one entry per photo, with the mediaId it was labelled with'),
  suggestedOrder: z.array(z.uuid()).max(10).describe('Every mediaId once, in the order that tells the story best (opening photo first)'),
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
    better: text(400).describe('For a weak idea: why another angle is stronger, or what detail to add; otherwise empty'),
    betterId: text(40).describe('For a weak idea: the id of the stronger angle in this list, or empty'),
    repeat: text(300).describe('When this angle repeats a recent post listed in "recent": say which, briefly; otherwise empty'),
  })).min(4).max(7),
});

const filled = (max: number) => z.string().min(1).max(max);
export const HOOK_TYPES = ['curiosity', 'recognition', 'emotion', 'insight', 'humour', 'story', 'question', 'contrast'] as const;
export const GenerateResult = z.object({
  hooks: z.array(z.object({
    text: filled(300).describe('One opening line, no line breaks'),
    type: z.enum(HOOK_TYPES),
    why: text(300).describe('Why it works for this creator and audience'),
  })).min(5).max(8).describe('The first hook is the one you recommend; slide 1 uses it as its heading'),
  slides: z.array(z.object({
    mediaId: z.uuid(),
    role: z.enum(SLIDE_ROLES),
    heading: text(300).describe('Short overlay text; *asterisks* mark one or two words to highlight'),
    body: text(600).describe('Optional smaller text; often empty'),
  })).min(1).max(10).describe('Exactly one slide per photo, in the order the photos were given'),
  captions: z.array(z.object({ kind: z.enum(CAPTION_KINDS), text: filled(2200) })).length(3).describe('One of each kind: short, story, community'),
  ctas: z.array(z.object({ type: z.enum(CTA_TYPES), text: filled(300) })).min(3).max(5),
  hashtags: z.array(text(60)).max(8).describe('Each starts with #, no spaces'),
  keywords: z.array(text(60)).max(8),
});

/* ---------- reels (Part 3: hooks and descriptions for an Instagram Reel) ----------
   A reel job is "write hooks (or descriptions) for reel <id>", optionally "replace item <id>". The worker reads the
   reel, its project, the approved strategy (when there is one) and the reel's existing items from the owner's rows. */

export const REEL_TONES = ['funny', 'educational', 'inspirational', 'emotional', 'direct', 'relaxed'] as const;
export const REEL_GOALS = ['none', 'follow', 'save', 'comment', 'link', 'buy'] as const;
export const REEL_LIMITS = {
  topic: 300, videoNotes: 2000, audience: 1000, toneNote: 300,
  hook: 300, spoken: 400, description: 2200, cta: 300, hashtags: 600,
  /** Items of one kind per reel (the database enforces it too). */
  perKind: 30,
} as const;
/** How many items one batch asks for. */
export const REEL_BATCH = { hooks: 5, descriptions: 3 } as const;

export const ReelBrief = z.object({
  topic: z.string().min(1).max(REEL_LIMITS.topic),
  videoNotes: text(REEL_LIMITS.videoNotes),
  audience: text(REEL_LIMITS.audience),
  tones: z.array(z.enum(REEL_TONES)).max(REEL_TONES.length),
  toneNote: text(REEL_LIMITS.toneNote),
  goal: z.enum(REEL_GOALS),
}).strict();
export type ReelBrief = z.infer<typeof ReelBrief>;

const ReelBase = {
  /** The project's answers; mostly empty when onboarding was skipped. */
  project: ProjectContext,
  strategy: StrategySummary.nullable(),
  reel: ReelBrief,
  /** How many new items to write (1 when replacing one). */
  count: z.number().int().min(1).max(10),
};
export const ReelHooksInput = z.object({
  ...ReelBase,
  /** Hooks the reel already has (never repeat them). */
  avoid: z.array(text(REEL_LIMITS.hook)).max(REEL_LIMITS.perKind).default([]),
  /** The hook being replaced, when regenerating one. */
  replace: z.object({ text: text(REEL_LIMITS.hook), spoken: text(REEL_LIMITS.spoken) }).strict().nullable().default(null),
}).strict();
export const ReelDescriptionsInput = z.object({
  ...ReelBase,
  /** The start of each description the reel already has (never repeat them). */
  avoid: z.array(text(300)).max(REEL_LIMITS.perKind).default([]),
  /** The creator's saved hooks (or the first ones), so the caption fits the video's opening. */
  hooks: z.array(text(REEL_LIMITS.hook)).max(5).default([]),
  replace: z.object({ text: text(REEL_LIMITS.description), cta: text(REEL_LIMITS.cta) }).strict().nullable().default(null),
}).strict();

export const ReelHooksResult = z.object({
  hooks: z.array(z.object({
    text: filled(150).describe('On-screen text for the first seconds of the reel: short (about 12 words at most), one line, no hashtags'),
    spoken: text(300).describe('Optional line the creator says out loud in the first two seconds; empty string when the on-screen text is enough'),
    type: z.enum(HOOK_TYPES),
  }).strict()).min(1).max(10).describe('Exactly "count" hooks, all different from each other and from "avoid"'),
}).strict();
export const ReelDescriptionsResult = z.object({
  descriptions: z.array(z.object({
    text: filled(2200).describe('The reel caption: the first line works on its own before "more"; short paragraphs; no hashtags in this field'),
    cta: text(300).describe('One call to action that fits the goal; empty string when none fits'),
    hashtags: z.array(text(60)).max(10).describe('Each starts with #, no spaces; specific beats generic'),
  }).strict()).min(1).max(5).describe('Exactly "count" descriptions, clearly different from each other and from "avoid"'),
}).strict();

export const INPUT_SCHEMAS = {
  strategy: StrategyInput,
  followups: FollowupsInput,
  image_analysis: ImageAnalysisInput,
  angles: AnglesInput,
  generate: GenerateInput,
  reel_hooks: ReelHooksInput,
  reel_descriptions: ReelDescriptionsInput,
} as const;

export const RESULT_SCHEMAS = {
  strategy: StrategyResult,
  followups: FollowupsResult,
  image_analysis: ImageAnalysisResult,
  angles: AnglesResult,
  generate: GenerateResult,
  reel_hooks: ReelHooksResult,
  reel_descriptions: ReelDescriptionsResult,
} as const;

export type JobInput<K extends JobKind> = z.infer<(typeof INPUT_SCHEMAS)[K]>;
export type JobResult<K extends JobKind> = z.infer<(typeof RESULT_SCHEMAS)[K]>;

/** Wraps every result so the UI can label mock output. */
export const ResultEnvelope = z.object({
  mode: z.enum(['mock', 'claude']),
  model: z.string().max(80).nullable(),
  lang: Lang,
  data: z.record(z.string(), z.unknown()),
  /** What the worker read from the database for this job, where the app needs it (angles: the story they answer). */
  basis: z.object({ story: z.string().max(6000) }).partial().optional(),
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
