/* /studio/[id]/story: the story behind the photos, and what the AI will use. */
import type { Metadata } from 'next';
import { StoryStep, type StoryContext } from '@/components/studio/StoryStep';
import { formatDate, translator, type MessageKey } from '@/i18n';
import { LOCALE_META } from '@/i18n/config';
import { STORY_FIELDS, type Story } from '@/lib/content';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { getProject } from '@/server/repositories/projects';
import { listContent } from '@/server/repositories/content';
import { effectiveLook, lookContext, loadPost, resumeInfoOf } from '@/server/services/content';
import { approvedStrategy } from '@/server/services/strategy';
import { notFoundOnMissing } from '../post';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('step.story') };
}

const clip = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const L = translator(locale);
  const { content, media } = await loadPost(ctx, id).catch(notFoundOnMissing);
  const [project, strat, lc, others] = await Promise.all([
    getProject(ctx.db, ctx.user.id, content.projectId), approvedStrategy(ctx, content.projectId), lookContext(ctx, content.projectId),
    listContent(ctx.db, ctx.user.id, content.projectId, 20),
  ]);
  const s = strat.approved;
  const audience = (project.audience ?? {}) as Record<string, unknown>;
  const look = effectiveLook(lc, content.lookId);
  const context: StoryContext = {
    strategy: s ? { version: s.version, approvedAt: s.approvedAt ? formatDate(locale, s.approvedAt) : '' } : null,
    voice: clip(s?.doc.tone.body ?? ''),
    audience: clip(s?.doc.audience.body || str(audience.ideal)),
    look: look.name ?? L('ctx.defaultLook'),
    photos: media.filter((m) => m.kind === 'image').length,
    analysed: media.filter((m) => m.analysis).length,
    language: LOCALE_META[locale].name,
    recent: others.filter((o) => o.id !== content.id && o.chosenAngle && o.title).slice(0, 3).map((o) => o.title),
  };
  const sample = {
    title: L('demo.storyTitle'),
    story: Object.fromEntries(STORY_FIELDS.map((k) => [k, L(`demo.story.${k}` as MessageKey)])) as Story,
  };
  return <StoryStep key={content.id} locale={locale} post={resumeInfoOf(content, media.length)} initial={content.story} title={content.title} context={context} sample={sample} />;
}
