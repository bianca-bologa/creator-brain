/* Builds a job's input from the database, never from the job's `input` column. A job only says what to run (kind)
   and for what (project, post); everything the model sees is read from rows owned by the job's user: the project
   (the creator's answers), its approved strategy, the post (format, story, chosen angle, look) and the post's media.
   Every query filters on user_id = job.user_id (the worker's key bypasses Row Level Security), the post must belong
   to the job's project, and every photo path must be exactly where the app stores that photo (images.ts). This
   mirrors what the app used to build (prototype/js/ai.js): same fields, same limits, same lenient reading of stored
   JSON. */
import {
  AnglesResult, FORMATS, ImageAnalysisResult, MODEL_IMAGE_TYPES, ProjectContext, REEL_BATCH, REEL_GOALS, REEL_LIMITS, REEL_TONES, STRATEGY_SECTIONS,
  type JobInput, type JobKind, type MediaRef, type ReelBrief,
} from './contract.ts';
import { JobError } from './errors.ts';
import { assertMediaPath, type MediaFile, type MediaScope } from './images.ts';

/* ---------- the rows the worker reads (a subset of the columns) ---------- */

export type ProjectRow = {
  id: string; user_id: string; name: string; creator_name: string; platform: string; followers: number | null; country: string;
  primary_language: string; account_status: string; profile: unknown; audience: unknown; objectives: unknown; extra: string;
  followups: unknown; default_look_id: string | null;
};
export type ContentRow = {
  id: string; user_id: string; project_id: string; title: string; format: string; story: unknown; chosen_angle: unknown; look_id: string | null;
};
export type MediaRow = {
  id: string; user_id: string; content_project_id: string; kind: string; mime_type: string; storage_path: string;
  preview_path: string | null; position: number; analysis: unknown;
};

export type ReelRow = {
  id: string; user_id: string; project_id: string; topic: string; video_notes: string; audience: string; tones: unknown; tone_note: string; goal: string;
};
export type ReelItemRow = {
  id: string; user_id: string; reel_id: string; kind: string; position: number; text: string; spoken: string; cta: string; saved: boolean;
};

/** Reads one user's rows. Every method must filter on that user_id. */
export type Rows = {
  project: (userId: string, projectId: string) => Promise<ProjectRow | null>;
  approvedStrategy: (userId: string, projectId: string) => Promise<{ sections: unknown } | null>;
  content: (userId: string, contentId: string) => Promise<ContentRow | null>;
  /** The post's media, by position. */
  media: (userId: string, contentId: string) => Promise<MediaRow[]>;
  /** The project's posts, most recently updated first. */
  recentContent: (userId: string, projectId: string, limit: number) => Promise<Pick<ContentRow, 'id' | 'title' | 'chosen_angle'>[]>;
  looks: (userId: string, projectId: string, ids: string[]) => Promise<{ id: string; name: string }[]>;
  reel: (userId: string, reelId: string) => Promise<ReelRow | null>;
  /** The reel's hooks and descriptions, by position. */
  reelItems: (userId: string, reelId: string) => Promise<ReelItemRow[]>;
};

/** The job as claimed: only its ids, kind and timestamps are used. */
export type JobRef = {
  user_id: string; project_id: string; content_project_id: string | null; kind: JobKind; created_at?: string | null;
  reel_id?: string | null; reel_item_id?: string | null;
};

export type BuiltInput = {
  input: unknown;
  /** The photos to send, in input order, with their stored paths (already checked). */
  files: MediaFile[];
  scope: MediaScope | null;
};

/* ---------- lenient readers for stored JSON ---------- */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const answers = (v: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(obj(v)).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].trim() !== '').map(([k, s]) => [k.slice(0, 60), s.slice(0, 4000)]));

function followupAnswers(raw: unknown): { question: string; answer: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const o = obj(x);
    const id = str(o.id), question = str(o.question), answer = str(o.answer);
    return id && question ? [{ question, answer, skipped: o.skipped === true }] : [];
  }).slice(0, 5).filter((q) => !q.skipped && q.answer.trim()).map((q) => ({ question: q.question.slice(0, 400), answer: q.answer.slice(0, 2000) }));
}

export function projectContext(p: ProjectRow): ProjectContext {
  const r = ProjectContext.safeParse({
    info: {
      name: p.name, creatorName: p.creator_name, platform: p.platform, followers: p.followers,
      country: p.country, primaryLanguage: p.primary_language, accountStatus: p.account_status,
    },
    profile: answers(p.profile),
    audience: answers(p.audience),
    objectives: answers(p.objectives),
    extra: p.extra,
    followupAnswers: followupAnswers(p.followups),
  });
  if (!r.success) throw new JobError('invalid_input');
  return r.data;
}

/** The approved strategy as the compact summary content jobs receive (section id -> text). */
export function strategySummary(sections: unknown): Partial<Record<(typeof STRATEGY_SECTIONS)[number], string>> {
  const o = obj(sections);
  const out: Partial<Record<(typeof STRATEGY_SECTIONS)[number], string>> = {};
  for (const k of STRATEGY_SECTIONS) {
    const s = obj(o[k]);
    const said = str(s.said), body = str(s.body), hyp = str(s.hypothesis);
    const text = [said && `Said: ${said}`, body, hyp && `Hypothesis: ${hyp}`].filter(Boolean).join('\n');
    if (text) out[k] = text.slice(0, 6000);
  }
  return out;
}

const STORY_LIMITS = { story: 6000, happened: 2000, emotion: 500, message: 1000, reaction: 500, particular: 2000, instructions: 2000 } as const;
export function parseStory(v: unknown): Record<keyof typeof STORY_LIMITS, string> {
  const o = obj(v);
  return Object.fromEntries(Object.entries(STORY_LIMITS).map(([k, max]) => [k, str(o[k]).slice(0, max)])) as Record<keyof typeof STORY_LIMITS, string>;
}

const AngleSchema = AnglesResult.shape.angles.element;
const AnalysisSchema = ImageAnalysisResult.shape.images.element.omit({ mediaId: true });
const analysisOf = (m: MediaRow) => { const r = m.analysis ? AnalysisSchema.safeParse(m.analysis) : null; return r?.success ? r.data : null; };
const formatOf = (f: string) => ((FORMATS as readonly string[]).includes(f) ? f : 'ig-carousel') as (typeof FORMATS)[number];
const isModelType = (t: string): t is MediaRef['mimeType'] => (MODEL_IMAGE_TYPES as readonly string[]).includes(t);

/** What the model gets for a photo: the browser-made preview (orientation applied, small), else a supported original. */
function photo(m: MediaRow, scope: MediaScope): { ref: MediaRef; file: MediaFile } | null {
  if (m.kind !== 'image') return null;
  const preview = m.preview_path != null;
  const path = preview ? m.preview_path : isModelType(m.mime_type) ? m.storage_path : null;
  if (path == null) return null;
  assertMediaPath(path, scope, m.id);
  if (preview && !path.endsWith('.preview.jpg')) throw new JobError('media_not_owned');
  return { ref: { mediaId: m.id, mimeType: preview ? 'image/jpeg' : (m.mime_type as MediaRef['mimeType']) }, file: { mediaId: m.id, path } };
}

/** The reel's brief as the model gets it. Stored values are read leniently (unknown tones dropped, lengths capped). */
export function reelBrief(r: ReelRow): ReelBrief {
  const tones = Array.isArray(r.tones) ? [...new Set(r.tones.filter((t): t is ReelBrief['tones'][number] => (REEL_TONES as readonly unknown[]).includes(t)))] : [];
  const topic = str(r.topic).trim().slice(0, REEL_LIMITS.topic);
  if (!topic) throw new JobError('invalid_input');
  return {
    topic, videoNotes: str(r.video_notes).slice(0, REEL_LIMITS.videoNotes), audience: str(r.audience).slice(0, REEL_LIMITS.audience),
    tones, toneNote: str(r.tone_note).slice(0, REEL_LIMITS.toneNote),
    goal: (REEL_GOALS as readonly string[]).includes(r.goal) ? (r.goal as ReelBrief['goal']) : 'none',
  };
}

/** A reel job: the reel must be the user's and in the job's project; a target item must be in the reel and of the job's kind. */
async function buildReelInput(job: JobRef, project: ProjectRow, rows: Rows): Promise<BuiltInput> {
  const uid = job.user_id, pid = job.project_id, rid = job.reel_id;
  if (job.content_project_id || !rid || !UUID_RE.test(rid)) throw new JobError('invalid_input');
  const reel = await rows.reel(uid, rid);
  if (!reel || reel.id !== rid || reel.user_id !== uid || reel.project_id !== pid) throw new JobError('invalid_input');
  const kind = job.kind === 'reel_hooks' ? 'hook' : 'description';
  const items = (await rows.reelItems(uid, rid)).filter((i) => i.user_id === uid && i.reel_id === rid).sort((a, b) => a.position - b.position);
  const mine = items.filter((i) => i.kind === kind);
  let target: ReelItemRow | null = null;
  if (job.reel_item_id) {
    target = mine.find((i) => i.id === job.reel_item_id) ?? null;
    if (!target) throw new JobError('invalid_input');
  }
  const room = REEL_LIMITS.perKind - mine.length;
  if (!target && room <= 0) throw new JobError('invalid_input');
  const batch = kind === 'hook' ? REEL_BATCH.hooks : REEL_BATCH.descriptions;
  const count = target ? 1 : Math.min(batch, room);
  const strat = await rows.approvedStrategy(uid, pid);
  const base = { project: projectContext(project), strategy: strat ? strategySummary(strat.sections) : null, reel: reelBrief(reel), count };
  if (kind === 'hook') {
    const input: JobInput<'reel_hooks'> = {
      ...base,
      avoid: mine.map((i) => str(i.text).slice(0, REEL_LIMITS.hook)).filter(Boolean),
      replace: target ? { text: str(target.text).slice(0, REEL_LIMITS.hook), spoken: str(target.spoken).slice(0, REEL_LIMITS.spoken) } : null,
    };
    return { input, files: [], scope: null };
  }
  const hooks = items.filter((i) => i.kind === 'hook');
  const picked = hooks.some((h) => h.saved) ? hooks.filter((h) => h.saved) : hooks;
  const input: JobInput<'reel_descriptions'> = {
    ...base,
    avoid: mine.map((i) => str(i.text).slice(0, 300)).filter(Boolean),
    hooks: picked.slice(0, 5).map((h) => str(h.text).slice(0, REEL_LIMITS.hook)).filter(Boolean),
    replace: target ? { text: str(target.text).slice(0, REEL_LIMITS.description), cta: str(target.cta).slice(0, REEL_LIMITS.cta) } : null,
  };
  return { input, files: [], scope: null };
}

/* ---------- building ---------- */

export async function buildJobInput(job: JobRef, rows: Rows): Promise<BuiltInput> {
  const uid = job.user_id, pid = job.project_id;
  if (!UUID_RE.test(uid) || !UUID_RE.test(pid)) throw new JobError('invalid_input');
  const project = await rows.project(uid, pid);
  if (!project || project.id !== pid || project.user_id !== uid) throw new JobError('invalid_input');

  /* Only reel jobs name a reel or an item (the database enforces it too). */
  if (job.kind === 'reel_hooks' || job.kind === 'reel_descriptions') return buildReelInput(job, project, rows);
  if (job.reel_id || job.reel_item_id) throw new JobError('invalid_input');

  if (job.kind === 'followups') {
    const input: JobInput<'followups'> = { project: projectContext(project) };
    return { input, files: [], scope: null };
  }
  if (job.kind === 'strategy') {
    const today = /^\d{4}-\d{2}-\d{2}/.exec(job.created_at ?? '')?.[0];
    const input: JobInput<'strategy'> = { project: projectContext(project), ...(today ? { today } : {}) };
    return { input, files: [], scope: null };
  }

  /* The content kinds: the post must be the user's and belong to the job's project. */
  const cid = job.content_project_id;
  if (!cid || !UUID_RE.test(cid)) throw new JobError('invalid_input');
  const content = await rows.content(uid, cid);
  if (!content || content.id !== cid || content.user_id !== uid || content.project_id !== pid) throw new JobError('invalid_input');
  const scope: MediaScope = { userId: uid, projectId: pid, contentId: cid };
  const media = (await rows.media(uid, cid)).filter((m) => m.user_id === uid && m.content_project_id === cid).sort((a, b) => a.position - b.position);
  const images = media.filter((m) => m.kind === 'image');

  if (job.kind === 'image_analysis') {
    const todo = images.filter((m) => !analysisOf(m)).map((m) => photo(m, scope)).filter((x) => !!x).slice(0, 10);
    const input: JobInput<'image_analysis'> = { media: todo.map((x) => x.ref) };
    return { input, files: todo.map((x) => x.file), scope };
  }

  const strat = await rows.approvedStrategy(uid, pid);
  const base = { project: projectContext(project), strategy: strat ? strategySummary(strat.sections) : null, format: formatOf(content.format), story: parseStory(content.story) };

  if (job.kind === 'angles') {
    const recent = (await rows.recentContent(uid, pid, 30)).flatMap((o) => {
      if (o.id === cid) return [];
      const a = AngleSchema.safeParse(o.chosen_angle);
      return a.success ? [{ title: str(o.title).slice(0, 160), approach: a.data.approach }] : [];
    }).slice(0, 5);
    const input: JobInput<'angles'> = {
      ...base,
      imageSummaries: images.flatMap((m) => { const a = analysisOf(m); return a ? [a.summary.slice(0, 400)] : []; }).slice(0, 10),
      recent,
    };
    return { input, files: [], scope };
  }

  /* generate: the chosen angle, the look's name, every usable photo in slide order. */
  const angle = AngleSchema.safeParse(content.chosen_angle);
  if (!angle.success) throw new JobError('invalid_input');
  const lookIds = [content.look_id, project.default_look_id].filter((x): x is string => !!x && UUID_RE.test(x));
  const looks = lookIds.length ? await rows.looks(uid, pid, lookIds) : [];
  const look = looks.find((l) => l.id === content.look_id) ?? looks.find((l) => l.id === project.default_look_id) ?? null;
  const photos = images.map((m) => photo(m, scope)).filter((x) => !!x);
  const a = angle.data;
  const input: JobInput<'generate'> = {
    ...base,
    angle: { name: a.name, approach: a.approach, objective: a.objective, line: a.line, why: a.why },
    lookName: look ? look.name.slice(0, 80) : null,
    media: photos.map((x) => x.ref),
    imageSummaries: images.flatMap((m) => { const s = analysisOf(m); return s ? [{ mediaId: m.id, summary: s.summary.slice(0, 400), calmArea: s.calmArea, cautions: s.cautions }] : []; }),
    videos: media.length - images.length,
  };
  return { input, files: photos.map((x) => x.file), scope };
}
