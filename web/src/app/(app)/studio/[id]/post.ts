/* Shared by the /studio/[id]/* pages: a missing or foreign post is a 404 (RLS and the repositories make both look
   the same), and the page title. */
import 'server-only';
import { notFound } from 'next/navigation';
import { RepoError } from '@/server/repositories/errors';

export const notFoundOnMissing = (e: unknown): never => {
  if (e instanceof RepoError && e.code === 'not_found') notFound();
  throw e;
};
