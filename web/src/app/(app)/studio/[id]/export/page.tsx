/* /studio/[id]/export (prd.md section 6): see components/studio/ExportView.tsx. */
import type { Metadata } from 'next';
import { ExportView } from '@/components/studio/ExportView';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { slideIndex, slidesData } from '../slidesData';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('ex.title') };
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireUser();
  const [{ id }, sp, locale] = await Promise.all([params, searchParams, getLocale()]);
  const data = await slidesData(ctx, id);
  return <ExportView key={data.post.id} locale={locale} data={data} start={slideIndex(sp.slide, data.slides.length)} />;
}
