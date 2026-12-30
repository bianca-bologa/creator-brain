import { requireApiUser } from '@/server/auth/session';
import { apiError, json } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user } = await requireApiUser(request);
    return json({ id: user.id, email: user.email });
  } catch (e) { return apiError(e); }
}
