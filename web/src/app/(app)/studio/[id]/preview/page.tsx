/* /studio/[id]/preview: built in step 5 (editor, preview and export). Keeps the step links working today. */
import Link from 'next/link';
import { FlowSteps } from '@/components/studio/FlowSteps';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { loadPost, resumeInfoOf } from '@/server/services/content';
import { notFoundOnMissing } from '../post';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const L = translator(locale);
  const { content, media } = await loadPost(ctx, id).catch(notFoundOnMissing);
  return (
    <div className="page">
      <FlowSteps L={L} post={resumeInfoOf(content, media.length)} current="preview" />
      <div className="empty">
        <div className="empty-art" aria-hidden="true" />
        <h1 className="h2">{L('soon.title')}</h1>
        <p className="muted">{L('soon.editor')}</p>
        <Link className="btn primary" href={`/studio/${content.id}/content`}>{L('soon.backContent')}</Link>
      </div>
    </div>
  );
}
