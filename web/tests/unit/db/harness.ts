import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = join(__dirname, '..', '..', '..', 'supabase', 'migrations');

export const migrationFiles = () => readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();

export async function applyMigrations(db: PGlite) {
  for (const f of migrationFiles()) await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
}

/** A fresh Postgres with the Supabase stand-in and all migrations applied. */
export async function freshDb() {
  const db = new PGlite();
  await db.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'));
  await applyMigrations(db);
  return db;
}

/** Runs fn as an API role: `authenticated` with auth.uid() = uid, `anon` when uid is null, or `service_role`. */
export async function as<T>(db: PGlite, uid: string | null | 'service', fn: (q: PGlite) => Promise<T>): Promise<T> {
  const sub = uid && uid !== 'service' ? uid : '';
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false);`);
  await db.exec(uid === 'service' ? 'set role service_role' : uid ? 'set role authenticated' : 'set role anon');
  try {
    return await fn(db);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
