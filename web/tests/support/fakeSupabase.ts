/* A local stand-in for Supabase, for tests and local walkthroughs only: PostgREST's HTTP API (the subset this app
   uses) and GET /auth/v1/user, served from PGlite with the real migrations and Row Level Security.
   Every request runs in its own transaction as `anon`, `authenticated` (auth.uid() = the token's sub) or
   `service_role` (the worker's secret key), exactly like the hosted database enforces it.
   Not a security boundary and never deployed: tokens are decoded, not verified.
   Run standalone: node tests/support/fakeSupabase.ts  (PORT, SERVICE_KEY, USER_ID, USER_EMAIL env). */
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MIGRATIONS = join(HERE, '..', '..', 'supabase', 'migrations');
const STUB = join(HERE, '..', 'unit', 'db', 'supabase-stub.sql');

export type FakeUser = { id: string; email: string };
type Who = { role: 'anon' | 'authenticated' | 'service_role'; sub: string; user: FakeUser | null };
type Result = { status: number; body?: unknown; headers?: Record<string, string> };

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s: string) => { const t = s.trim(); if (!IDENT.test(t)) throw new HttpError(400, 'PGRST100', `bad identifier ${t.slice(0, 40)}`); return `"${t}"`; };

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

function decodeJwt(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>; } catch { return null; }
}

function pgStatus(code: string | undefined, role: Who['role']): number {
  switch (code) {
    case '42501': return role === 'anon' ? 401 : 403;
    case '23505': case '23503': return 409;
    case '23514': case '23502': case '22P02': case '22023': return 400;
    case 'P0002': return 404;
    case '53400': return 500;
    default: return 400;
  }
}

export async function createFakeSupabase(o: { users: FakeUser[]; serviceKey: string }) {
  const db = new PGlite();
  await db.exec(readFileSync(STUB, 'utf8'));
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  for (const u of o.users) await db.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [u.id, u.email]);

  let lock: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const run = lock.then(fn, fn); lock = run.catch(() => undefined); return run; };

  const who = (req: IncomingMessage): Who => {
    const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const apikey = String(req.headers.apikey ?? '');
    if (auth === o.serviceKey || (!auth && apikey === o.serviceKey)) return { role: 'service_role', sub: '', user: null };
    const claims = auth ? decodeJwt(auth) : null;
    const user = claims && typeof claims.sub === 'string' ? o.users.find((u) => u.id === claims.sub) ?? null : null;
    if (user && typeof claims?.exp === 'number' && claims.exp * 1000 > Date.now()) return { role: 'authenticated', sub: user.id, user };
    return { role: 'anon', sub: '', user: null };
  };

  async function asRole<T>(w: Who, fn: () => Promise<T>): Promise<T> {
    return serial(async () => {
      await db.exec('begin');
      try {
        await db.exec(`set local role ${w.role}`);
        await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [w.sub]);
        const r = await fn();
        await db.exec('commit');
        return r;
      } catch (e) {
        await db.exec('rollback').catch(() => undefined);
        throw e;
      }
    });
  }

  function where(params: URLSearchParams, args: unknown[]): string {
    const parts: string[] = [];
    for (const [k, raw] of params) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)) continue;
      const col = ident(k);
      const neg = raw.startsWith('not.');
      const v = neg ? raw.slice(4) : raw;
      const dot = v.indexOf('.');
      const op = v.slice(0, dot), val = v.slice(dot + 1);
      let sql: string;
      const p = (x: unknown) => { args.push(x); return `$${args.length}`; };
      switch (op) {
        case 'eq': sql = `${col} = ${p(val)}`; break;
        case 'neq': sql = `${col} <> ${p(val)}`; break;
        case 'gt': sql = `${col} > ${p(val)}`; break;
        case 'gte': sql = `${col} >= ${p(val)}`; break;
        case 'lt': sql = `${col} < ${p(val)}`; break;
        case 'lte': sql = `${col} <= ${p(val)}`; break;
        case 'is': if (!['null', 'true', 'false'].includes(val)) throw new HttpError(400, 'PGRST100', 'bad is'); sql = `${col} is ${val}`; break;
        case 'in': sql = `${col}::text = any(${p(val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')))})`; break;
        default: throw new HttpError(400, 'PGRST100', `unsupported operator ${op}`);
      }
      parts.push(neg ? `not (${sql})` : sql);
    }
    return parts.length ? ` where ${parts.join(' and ')}` : '';
  }
  const columns = (sel: string | null) => (!sel || sel.trim() === '*' ? '*' : sel.split(',').map(ident).join(', '));
  const order = (params: URLSearchParams) => {
    const o2 = params.get('order');
    if (!o2) return '';
    return ' order by ' + o2.split(',').map((x) => { const [c, dir, nulls] = x.split('.'); return `${ident(c ?? '')} ${dir === 'desc' ? 'desc' : 'asc'}${nulls === 'nullsfirst' ? ' nulls first' : nulls === 'nullslast' ? ' nulls last' : ''}`; }).join(', ');
  };
  const limit = (params: URLSearchParams) => { const n = Number(params.get('limit')); return Number.isInteger(n) && n > 0 ? ` limit ${n}` : ''; };

  async function table(req: IncomingMessage, w: Who, name: string, params: URLSearchParams, body: unknown): Promise<Result> {
    const t = `public.${ident(name)}`;
    const prefer = String(req.headers.prefer ?? '');
    const single = String(req.headers.accept ?? '').includes('vnd.pgrst.object+json');
    const wantRows = prefer.includes('return=representation');
    const sel = columns(params.get('select'));
    const args: unknown[] = [];
    const finish = (rows: Record<string, unknown>[], total?: number): Result => {
      const headers: Record<string, string> = {};
      if (total !== undefined) headers['content-range'] = `${rows.length ? `0-${rows.length - 1}` : '*'}/${total}`;
      if (single) {
        if (rows.length !== 1) throw new HttpError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned');
        return { status: 200, body: rows[0], headers };
      }
      return { status: 200, body: rows, headers };
    };
    return asRole(w, async () => {
      if (req.method === 'GET' || req.method === 'HEAD') {
        const filter = where(params, args);
        const counted = prefer.includes('count=exact') ? (await db.query<{ n: number }>(`select count(*)::int as n from ${t}${filter}`, args)).rows[0]?.n ?? 0 : undefined;
        if (req.method === 'HEAD') return { status: 200, headers: { 'content-range': `*/${counted ?? 0}` } };
        const rows = (await db.query<Record<string, unknown>>(`select ${sel} from ${t}${filter}${order(params)}${limit(params)}`, args)).rows;
        return finish(rows, counted);
      }
      if (req.method === 'POST') {
        const list = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
        const out: Record<string, unknown>[] = [];
        for (const row of list) {
          const cols = Object.keys(row).map(ident);
          const q = cols.length
            ? `insert into ${t} (${cols.join(', ')}) select ${cols.join(', ')} from jsonb_populate_record(null::${t}, $1::jsonb) returning ${sel}`
            : `insert into ${t} default values returning ${sel}`;
          out.push(...(await db.query<Record<string, unknown>>(q, cols.length ? [JSON.stringify(row)] : [])).rows);
        }
        return wantRows ? finish(out) : { status: 201 };
      }
      if (req.method === 'PATCH') {
        const cols = Object.keys(body as Record<string, unknown>).map(ident);
        if (!cols.length) throw new HttpError(400, 'PGRST100', 'empty update');
        args.push(JSON.stringify(body));
        const filter = where(params, args);
        const rows = (await db.query<Record<string, unknown>>(
          `update ${t} set (${cols.join(', ')}) = (select ${cols.join(', ')} from jsonb_populate_record(null::${t}, $1::jsonb))${filter} returning ${sel}`, args)).rows;
        return wantRows ? finish(rows) : { status: 204 };
      }
      if (req.method === 'DELETE') {
        const rows = (await db.query<Record<string, unknown>>(`delete from ${t}${where(params, args)} returning ${sel}`, args)).rows;
        return wantRows ? finish(rows) : { status: 204 };
      }
      throw new HttpError(405, 'PGRST000', 'method');
    });
  }

  async function rpc(w: Who, fn: string, body: unknown): Promise<Result> {
    const name = ident(fn);
    const info = (await db.query<{ set: boolean; typtype: string; typname: string }>(
      `select p.proretset as set, t.typtype, t.typname from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type t on t.oid = p.prorettype
        where n.nspname = 'public' and p.proname = $1`, [fn])).rows[0];
    if (!info) throw new HttpError(404, 'PGRST202', 'function not found');
    const a = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const args: unknown[] = [];
    const named = Object.entries(a).map(([k, v]) => { args.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v); return `${ident(k)} => $${args.length}`; }).join(', ');
    return asRole(w, async () => {
      if (info.typtype === 'c') {
        const rows = (await db.query<Record<string, unknown>>(`select * from public.${name}(${named})`, args)).rows;
        if (info.set) return { status: 200, body: rows };
        const row = rows[0];
        return { status: 200, body: row && Object.values(row).some((v) => v !== null) ? row : null };
      }
      const r = (await db.query<{ v: unknown }>(`select public.${name}(${named}) as v`, args)).rows[0];
      if (info.typname === 'void') return { status: 204 };
      return { status: 200, body: r?.v ?? null };
    });
  }

  async function handle(req: IncomingMessage): Promise<Result> {
    const url = new URL(req.url ?? '/', 'http://local');
    const w = who(req);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    const body: unknown = raw ? JSON.parse(raw) : null;
    if (url.pathname === '/auth/v1/user') {
      if (!w.user) return { status: 401, body: { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' } };
      return { status: 200, body: { id: w.user.id, aud: 'authenticated', role: 'authenticated', email: w.user.email, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' } };
    }
    if (url.pathname === '/auth/v1/logout') return { status: 204 };
    const m = /^\/rest\/v1\/(rpc\/)?([a-z_][a-z0-9_]*)$/.exec(url.pathname);
    if (!m) return { status: 404, body: { message: 'not found' } };
    return m[1] ? rpc(w, m[2] ?? '', body) : table(req, w, m[2] ?? '', url.searchParams, body);
  }

  const listener = (req: IncomingMessage, res: ServerResponse) => {
    const w = who(req);
    handle(req).then((r) => {
      res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      res.end(r.body === undefined || r.status === 204 ? '' : JSON.stringify(r.body));
    }, (e: unknown) => {
      const code = e instanceof HttpError ? e.code : (e as { code?: string }).code;
      const status = e instanceof HttpError ? e.status : pgStatus(code, w.role);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ code: code ?? 'PGRST000', message: e instanceof Error ? e.message : 'error', details: null, hint: null }));
    });
  };

  return {
    db,
    listen: (port: number, host = '127.0.0.1') => new Promise<Server>((resolve) => { const s = createServer(listener); s.listen(port, host, () => resolve(s)); }),
    close: () => db.close(),
  };
}

/** A token the fake accepts for a user (unsigned: test use only). */
export function fakeToken(user: FakeUser, ttlSeconds = 3600): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - ttlSeconds, session_id: 'fake' })}.fake`;
}

if (import.meta.main) {
  const user = { id: process.env.USER_ID ?? '11111111-1111-4111-8111-111111111111', email: process.env.USER_EMAIL ?? 'owner@example.com' };
  const fake = await createFakeSupabase({ users: [user], serviceKey: process.env.SERVICE_KEY ?? 'sb_secret_fake_local_only_0000' });
  const port = Number(process.env.PORT ?? 3399);
  await fake.listen(port);
  console.log(`fake supabase on http://127.0.0.1:${port}`);
}
