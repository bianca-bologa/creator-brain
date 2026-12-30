/* DELETE: removes one media file from a post (the row, then the stored original and preview). */
import { requireApiUser } from '@/server/auth/session';
import { apiError, json } from '@/server/http';
import { removeMedia } from '@/server/services/content';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; mediaId: string }> }) {
  try {
    const ctx = await requireApiUser(request);
    const p = await params;
    await removeMedia(ctx, p.id, p.mediaId);
    return json({ ok: true });
  } catch (e) { return apiError(e); }
}
