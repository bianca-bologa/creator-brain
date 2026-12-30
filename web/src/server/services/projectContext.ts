/* What the AI gets to know about a project: the creator's own answers, exactly as saved (ProjectContext in the shared
   contract). Built on the server from the stored row, never from what the browser sends. */
import 'server-only';
import { parseFollowups } from '@/lib/onboarding';
import { ProjectContext } from '@/shared/ai/schemas';
import type { ProjectRow } from '@/types/db';

const answers = (v: unknown): Record<string, string> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].trim() !== '').map(([k, s]) => [k.slice(0, 60), s.slice(0, 4000)]));
};

export function projectContext(p: ProjectRow): ProjectContext {
  return ProjectContext.parse({
    info: {
      name: p.name, creatorName: p.creator_name, platform: p.platform, followers: p.followers,
      country: p.country, primaryLanguage: p.primary_language, accountStatus: p.account_status,
    },
    profile: answers(p.profile),
    audience: answers(p.audience),
    objectives: answers(p.objectives),
    extra: p.extra,
    followupAnswers: parseFollowups(p.followups).filter((q) => !q.skipped && q.answer.trim()).map((q) => ({ question: q.question.slice(0, 400), answer: q.answer.slice(0, 2000) })),
  });
}
