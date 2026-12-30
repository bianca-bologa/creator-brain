/* GET: fresh signed URLs of each slide's ORIGINAL photo, for exporting at full resolution (the app renders the
   files itself; originals are never modified). POST: records a finished export (status "exported", exported_at). */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json } from '@/server/http';
import { exportSources, recordExport } from '@/server/services/editor';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    return json({ sources: await exportSources(ctx, (await params).id) });
  } catch (e) { return apiError(e); }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const ctx = await requireApiUser(request);
    const c = await recordExport(ctx, (await params).id);
    return json({ status: c.status, exportedAt: c.exportedAt });
  } catch (e) { return apiError(e); }
}
