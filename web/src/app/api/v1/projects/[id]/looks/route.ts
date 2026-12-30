/* GET: a project's looks and its default look. POST: create a look from a starter ({ templateId: string | null };
   null is "Build a new look"). The web app uses server actions; this is the same logic for a future native app. */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json, readJson } from '@/server/http';
import { getLocale } from '@/server/preferences';
import { createFromStarter, loadLooks } from '@/server/services/looks';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    const { looks, defaultLookId } = await loadLooks(ctx, (await params).id);
    return json({ looks, defaultLookId });
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    const body = (await readJson(request, 4096)) as { templateId?: unknown } | null;
    const templateId = body && typeof body.templateId === 'string' ? body.templateId : null;
    const look = await createFromStarter(ctx, (await params).id, templateId, await getLocale());
    return json({ look }, 201);
  } catch (e) { return apiError(e); }
}
