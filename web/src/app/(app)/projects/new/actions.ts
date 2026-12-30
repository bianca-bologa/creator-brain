'use server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { ZodError } from 'zod';
import { PREF_COOKIE_OPTIONS, PROJECT_COOKIE } from '@/lib/preferences';
import { requireUser } from '@/server/auth/session';
import { getLocale } from '@/server/preferences';
import { createProject } from '@/server/repositories/projects';

export type NewProjectState = { error: 'name' | 'generic' } | null;

export async function createProjectAction(_prev: NewProjectState, form: FormData): Promise<NewProjectState> {
  const { db, user } = await requireUser();
  let id: string;
  try {
    const p = await createProject(db, user.id, {
      name: String(form.get('name') ?? ''),
      creatorName: String(form.get('creatorName') ?? ''),
      platform: String(form.get('platform') ?? 'instagram'),
      lang: await getLocale(),
    });
    id = p.id;
  } catch (e) {
    if (e instanceof ZodError) return { error: e.issues.some((i) => i.path[0] === 'name') ? 'name' : 'generic' };
    console.error('[projects] create failed');
    return { error: 'generic' };
  }
  (await cookies()).set(PROJECT_COOKIE, id, PREF_COOKIE_OPTIONS);
  redirect('/');
}
