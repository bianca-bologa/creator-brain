/* Reels (Part 3): the views the screens get, and small pure helpers shared by the server and the browser. */
import { REEL_GOALS, REEL_LIMITS, REEL_TONES } from '@/shared/ai/schemas';

export { REEL_GOALS, REEL_LIMITS, REEL_TONES };
export type ReelTone = (typeof REEL_TONES)[number];
export type ReelGoal = (typeof REEL_GOALS)[number];
export type ReelItemKind = 'hook' | 'description';

export type ReelView = {
  id: string;
  projectId: string;
  topic: string;
  videoNotes: string;
  audience: string;
  tones: ReelTone[];
  toneNote: string;
  goal: ReelGoal;
  lang: 'ro' | 'en';
  status: 'draft' | 'ready';
  hooksJobId: string | null;
  descriptionsJobId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReelItemView = {
  id: string;
  kind: ReelItemKind;
  position: number;
  text: string;
  spoken: string;
  type: string;
  cta: string;
  hashtags: string;
  saved: boolean;
  source: 'ai' | 'edited';
  aiJobId: string | null;
  lang: 'ro' | 'en';
};

/** The brief as the form edits it. */
export type ReelFields = { topic: string; videoNotes: string; audience: string; tones: ReelTone[]; toneNote: string; goal: ReelGoal };

/** What the list shows for a reel: "generating" while a job is waiting or running, "failed" when the last one failed. */
export type ReelListStatus = 'draft' | 'generating' | 'ready' | 'failed';
export type ReelListItem = { id: string; topic: string; status: ReelListStatus; hooks: number; descriptions: number; saved: number; createdAt: string };

/** What one tap on "Copy" puts on the clipboard: a hook's on-screen text, or a caption ready to paste. */
export function copyTextOf(item: Pick<ReelItemView, 'kind' | 'text' | 'cta' | 'hashtags'>): string {
  if (item.kind === 'hook') return item.text.trim();
  return [item.text.trim(), item.cta.trim(), item.hashtags.trim()].filter(Boolean).join('\n\n');
}

/** Saved items first, then in the order they were written. */
export const sortItems = <T extends Pick<ReelItemView, 'saved' | 'position'>>(items: T[]): T[] =>
  [...items].sort((a, b) => Number(b.saved) - Number(a.saved) || a.position - b.position);

/** A short audience line to prefill a new reel from the project's onboarding answers, or ''. */
export function audienceHint(audience: unknown): string {
  const a = audience && typeof audience === 'object' && !Array.isArray(audience) ? (audience as Record<string, unknown>) : {};
  const s = (k: string) => (typeof a[k] === 'string' ? (a[k] as string).trim() : '');
  const main = s('ideal') || [s('age'), s('location'), s('interests')].filter(Boolean).join(', ');
  return main.replace(/\s+/g, ' ').slice(0, REEL_LIMITS.audience);
}
