/* GET: a project's posts for the Studio list (thumbnails as short-lived signed URLs).
   POST: "Create new content" ({ format }); an untouched draft of the project is reused. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { getLocale } from '@/server/preferences';
import { createOrResumeDraft, loadStudio } from '@/server/services/content';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    return json({ content: await loadStudio(ctx, (await params).id) });
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    const content = await createOrResumeDraft(ctx, (await params).id, await readJson(request, 4096), await getLocale());
    return json({ content }, 201);
  } catch (e) { return apiError(e); }
}
