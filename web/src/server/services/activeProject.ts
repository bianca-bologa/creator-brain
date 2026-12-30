/* The project the signed-in pages show: the one in the project cookie if it is still the user's, else the most
   recently updated one. The cookie is only a hint and is always checked against the user's own projects. */
import 'server-only';
import type { ProjectRow } from '@/types/db';
import type { AuthedContext } from '../auth/session';
import { getProjectHint } from '../preferences';
import { RepoError } from '../repositories/errors';
import { getProject, listProjects } from '../repositories/projects';

export async function getActiveProject(ctx: AuthedContext): Promise<ProjectRow | null> {
  const hint = await getProjectHint();
  if (hint) {
    try { return await getProject(ctx.db, ctx.user.id, hint); } catch (e) { if (!(e instanceof RepoError && e.code === 'not_found')) throw e; }
  }
  const [latest] = await listProjects(ctx.db, ctx.user.id);
  return latest ? getProject(ctx.db, ctx.user.id, latest.id) : null;
}
