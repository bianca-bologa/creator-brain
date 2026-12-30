/* /studio/[id]/preview (prd.md section 6): see components/studio/PreviewView.tsx. */
import type { Metadata } from 'next';
import { PreviewView } from '@/components/studio/PreviewView';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { slideIndex, slidesData } from '../slidesData';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('pv.title') };
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireUser();
  const [{ id }, sp, locale] = await Promise.all([params, searchParams, getLocale()]);
  const data = await slidesData(ctx, id);
  return <PreviewView key={data.post.id} locale={locale} data={data} start={slideIndex(sp.slide, data.slides.length)} />;
}
