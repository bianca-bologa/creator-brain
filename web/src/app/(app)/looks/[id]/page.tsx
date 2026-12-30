/* /looks/[id]: the Look builder for one of the user's looks. */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LookBuilder } from '@/components/looks/LookBuilder';
import { translator } from '@/i18n';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { RepoError } from '@/server/repositories/errors';
import { loadLook } from '@/server/services/looks';
import { toLookData } from '../lookData';

const notFoundOnMissing = (e: unknown): never => { if (e instanceof RepoError && e.code === 'not_found') notFound(); throw e; };

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('lb.title') };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const { look, isDefault } = await loadLook(ctx, id).catch(notFoundOnMissing);
  return <LookBuilder key={look.id} locale={locale} look={toLookData(look)} isDefault={isDefault} />;
}
