/* GET: the caller's projects. POST: create a project ({ name, creatorName?, platform?, lang? }). */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { createProject, listProjects } from '@/server/repositories/projects';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { db, user } = await requireApiUser(request);
    return json({ projects: await listProjects(db, user.id) });
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireApiUser(request);
    const project = await createProject(db, user.id, await readJson(request));
    return json({ project }, 201);
  } catch (e) { return apiError(e); }
}
