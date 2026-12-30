/* /studio/[id]/media: format and photos of a post. */
import type { Metadata } from 'next';
import { MediaStep } from '@/components/studio/MediaStep';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { loadPost, resumeInfoOf, withUrls } from '@/server/services/content';
import { notFoundOnMissing } from '../post';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('new.h1Existing') };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const { content, media } = await loadPost(ctx, id).catch(notFoundOnMissing);
  const items = await withUrls(ctx, media);
  return <MediaStep key={content.id} locale={locale} projectId={content.projectId} post={resumeInfoOf(content, media.length)} initialFormat={content.format} initialMedia={items} />;
}
