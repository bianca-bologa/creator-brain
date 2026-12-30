/* The private "media" bucket, used with the signed-in user's own session: the storage.objects policies allow a user
   only objects under "<their user id>/". The app never uploads through its own server (Vercel limits request bodies):
   it hands the browser a signed upload URL for a path the server chose, then checks what arrived.
   Photos are shown through short-lived signed URLs. Errors are mapped to codes; storage messages are not shown. */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { RepoError } from './repositories/errors';

type Db = SupabaseClient<Database>;
export const MEDIA_BUCKET = 'media';
/** Signed photo URLs live one hour; pages are rendered again long before. */
export const SIGNED_URL_SECONDS = 3600;

const bucket = (db: Db) => db.storage.from(MEDIA_BUCKET);

export type SignedUpload = { path: string; url: string };

/** A one-time upload URL for exactly this path (valid two hours, no overwrite). Needs insert rights on the path. */
export async function signedUploadUrl(db: Db, path: string): Promise<SignedUpload> {
  const { data, error } = await bucket(db).createSignedUploadUrl(path);
  if (error || !data) throw new RepoError('db', 'storage sign upload failed');
  return { path, url: data.signedUrl };
}

export type StoredObject = { size: number; contentType: string };

/** Size and type of a stored object, or null when it is missing (or not the user's). */
export async function objectInfo(db: Db, path: string): Promise<StoredObject | null> {
  const { data, error } = await bucket(db).info(path);
  if (error || !data) return null;
  const d = data as { size?: unknown; contentType?: unknown; metadata?: { mimetype?: unknown; size?: unknown } | null };
  const size = Number(d.size ?? d.metadata?.size);
  const contentType = String(d.contentType ?? d.metadata?.mimetype ?? '').split(';')[0]!.trim().toLowerCase();
  if (!Number.isFinite(size) || size <= 0) return null;
  return { size, contentType };
}

/** Signed read URLs for many paths at once; paths that fail are left out. */
export async function signedUrls(db: Db, paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  const { data, error } = await bucket(db).createSignedUrls(unique, SIGNED_URL_SECONDS);
  if (error || !data) {
    console.error('[storage] signing failed');
    return {};
  }
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl && !d.error) out[d.path] = d.signedUrl;
  return out;
}

/** Every object directly inside a folder (uploads that never got a database row included). */
export async function listFolder(db: Db, folder: string): Promise<string[]> {
  const { data, error } = await bucket(db).list(folder, { limit: 100 });
  if (error) throw new RepoError('db', 'storage list failed');
  return (data ?? []).filter((o) => o.name && o.id !== null).map((o) => `${folder}/${o.name}`);
}

export async function removeObjects(db: Db, paths: string[]): Promise<void> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return;
  const { error } = await bucket(db).remove(unique);
  if (error) throw new RepoError('db', 'storage remove failed');
}
