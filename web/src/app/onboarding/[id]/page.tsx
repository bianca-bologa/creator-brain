/* /onboarding/:id resumes at the furthest step reached (step 6, the strategy, once steps 1-5 are submitted). */
import { notFound, redirect } from 'next/navigation';
import { resumeStep } from '@/lib/onboarding';
import { requireUser } from '@/server/auth/session';
import { RepoError } from '@/server/repositories/errors';
import { getProject } from '@/server/repositories/projects';
import { approvedStrategy } from '@/server/services/strategy';

export default async function Resume({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireUser();
  const { id } = await params;
  const project = await getProject(ctx.db, ctx.user.id, id).catch((e) => { if (e instanceof RepoError && e.code === 'not_found') notFound(); throw e; });
  const { approved } = await approvedStrategy(ctx, project.id);
  if (project.onboarded && approved) redirect('/strategy');
  redirect(`/onboarding/${project.id}/${resumeStep(project, !!approved)}`);
}
