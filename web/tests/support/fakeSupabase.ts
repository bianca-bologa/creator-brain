/* A local stand-in for Supabase, for tests and local walkthroughs only: PostgREST's HTTP API (the subset this app
   uses), GET /auth/v1/user and the Storage API calls the app and worker make (signed upload URLs, uploads, object
   info, list, signed read URLs, download, remove), served from PGlite with the real migrations and Row Level
   Security. Storage permissions are the real storage.objects policies: every object operation inserts, selects or
   deletes the object's row as the caller's role. File bytes are kept in memory.
   Every request runs in its own transaction as `anon`, `authenticated` (auth.uid() = the token's sub) or
   `service_role` (the worker's secret key), exactly like the hosted database enforces it.
   Not a security boundary and never deployed: tokens are decoded, not verified.
   Run standalone: node tests/support/fakeSupabase.ts  (PORT, SERVICE_KEY, USER_ID, USER_EMAIL env). */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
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
type Result = { status: number; body?: unknown; headers?: Record<string, string>; raw?: Buffer };
type StoredFile = { bytes: Buffer; mime: string; createdAt: string };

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

  /* ---------- Storage ---------- */
  const files = new Map<string, StoredFile>(); // key: "<bucket>/<name>"
  const secret = randomBytes(32);
  const sign = (claims: Record<string, unknown>) => {
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
  };
  const verifyToken = (token: string, kind: 'upload' | 'read', bucket: string, name: string): Record<string, unknown> | null => {
    const [payload, mac] = token.split('.');
    if (!payload || !mac) return null;
    const want = createHmac('sha256', secret).update(payload).digest();
    const got = Buffer.from(mac, 'base64url');
    if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
    const c = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (c.k !== kind || c.b !== bucket || c.n !== name || typeof c.x !== 'number' || c.x * 1000 < Date.now()) return null;
    return c;
  };
  const objectName = (segments: string[]) => {
    const parts = segments.map((x) => decodeURIComponent(x));
    if (!parts.length || parts.some((x) => x === '' || x === '.' || x === '..')) throw new HttpError(400, 'InvalidKey', 'invalid key');
    return parts.join('/');
  };
  const storageError = (status: number, error: string, message: string) => new HttpError(status, error, message);
  /** Runs `sql` on storage.objects as the caller; the row-level policies decide. Returns the rows it touched. */
  const objectRows = (w: Who, sql: string, args: unknown[]) => asRole(w, async () => (await db.query<Record<string, unknown>>(sql, args)).rows);
  const canInsert = (w: Who, bucket: string, name: string) => asRole(w, async () => {
    await db.exec('savepoint chk');
    try { await db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]); }
    finally { await db.exec('rollback to savepoint chk'); }
  });
  const canSelect = async (w: Who, bucket: string, name: string) =>
    (await objectRows(w, 'select name from storage.objects where bucket_id = $1 and name = $2', [bucket, name])).length === 1;
  const fileInfo = (bucket: string, name: string, f: StoredFile) => ({
    id: `${bucket}/${name}`, name, version: '1', size: f.bytes.length, content_type: f.mime, cache_control: 'max-age=3600',
    etag: `"${f.bytes.length}"`, metadata: { size: f.bytes.length, mimetype: f.mime }, last_modified: f.createdAt, created_at: f.createdAt,
  });

  async function putObject(w: Who, bucket: string, name: string, req: IncomingMessage, bytes: Buffer): Promise<Result> {
    const b = (await db.query<{ file_size_limit: number | null; allowed_mime_types: string[] | null }>('select file_size_limit, allowed_mime_types from storage.buckets where id = $1', [bucket])).rows[0];
    if (!b) throw storageError(404, 'Bucket not found', 'Bucket not found');
    const mime = String(req.headers['content-type'] ?? 'application/octet-stream').split(';')[0]!.trim().toLowerCase();
    if (mime.startsWith('multipart/')) throw storageError(400, 'InvalidRequest', 'the fake accepts raw bodies only');
    if (b.file_size_limit && bytes.length > Number(b.file_size_limit)) throw storageError(413, 'Payload too large', 'The object exceeded the maximum allowed size');
    if (b.allowed_mime_types?.length && !b.allowed_mime_types.includes(mime)) throw storageError(415, 'invalid_mime_type', `mime type ${mime} is not supported`);
    if (!bytes.length) throw storageError(400, 'InvalidRequest', 'empty body');
    if (files.has(`${bucket}/${name}`)) throw storageError(409, 'Duplicate', 'The resource already exists');
    await asRole(w, async () => { await db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]); });
    files.set(`${bucket}/${name}`, { bytes, mime, createdAt: new Date().toISOString() });
    return { status: 200, body: { Key: `${bucket}/${name}`, Id: `${bucket}/${name}` } };
  }

  async function storage(req: IncomingMessage, w: Who, url: URL, raw: Buffer): Promise<Result> {
    const seg = url.pathname.replace(/^\/storage\/v1\//, '').split('/').filter((x, i, a) => x !== '' || i < a.length - 1);
    const json = () => (raw.length ? JSON.parse(raw.toString('utf8')) as Record<string, unknown> : {});
    const m = req.method ?? 'GET';
    if (seg[0] !== 'object') return { status: 404, body: { statusCode: '404', error: 'not_found', message: 'not found' } };
    const route = seg[1] ?? '';
    // Signed upload URL: POST /object/upload/sign/:bucket/:name ; upload: PUT same path ?token=
    if (route === 'upload' && seg[2] === 'sign') {
      const bucket = seg[3] ?? '', name = objectName(seg.slice(4));
      if (m === 'POST') {
        if (w.role === 'anon') throw storageError(400, 'Unauthorized', 'Invalid JWT');
        await canInsert(w, bucket, name);
        const token = sign({ k: 'upload', b: bucket, n: name, r: w.role, s: w.sub, x: Math.floor(Date.now() / 1000) + 7200 });
        return { status: 200, body: { url: `/object/upload/sign/${bucket}/${name}?token=${token}` } };
      }
      if (m === 'PUT') {
        const c = verifyToken(url.searchParams.get('token') ?? '', 'upload', bucket, name);
        if (!c) throw storageError(400, 'InvalidSignature', 'The signature is invalid or has expired');
        const as: Who = { role: c.r === 'service_role' ? 'service_role' : 'authenticated', sub: String(c.s ?? ''), user: null };
        return putObject(as, bucket, name, req, raw);
      }
    }
    if (route === 'info' && m === 'GET') {
      const bucket = seg[2] ?? '', name = objectName(seg.slice(3));
      const f = files.get(`${bucket}/${name}`);
      if (!f || !(await canSelect(w, bucket, name))) throw storageError(404, 'not_found', 'Object not found');
      return { status: 200, body: fileInfo(bucket, name, f) };
    }
    if (route === 'list' && m === 'POST') {
      const bucket = seg[2] ?? '';
      const b = json();
      const prefix = String(b.prefix ?? '').replace(/\/+$/, '');
      const rows = await objectRows(w, 'select name from storage.objects where bucket_id = $1 and name like $2 order by name', [bucket, `${prefix.replace(/[\\%_]/g, '\\$&')}/%`]);
      const search = String(b.search ?? '');
      const out = rows.map((r) => String(r.name)).filter((n) => !n.slice(prefix.length + 1).includes('/'))
        .map((n) => ({ n, short: n.slice(prefix.length + 1) })).filter((x) => !search || x.short.includes(search))
        .slice(Number(b.offset ?? 0), Number(b.offset ?? 0) + Number(b.limit ?? 100))
        .map((x) => { const f = files.get(`${bucket}/${x.n}`); return { name: x.short, id: x.n, updated_at: f?.createdAt, created_at: f?.createdAt, metadata: f ? { size: f.bytes.length, mimetype: f.mime } : null }; });
      return { status: 200, body: out };
    }
    if (route === 'sign') {
      const bucket = seg[2] ?? '';
      if (m === 'POST' && seg.length === 3) {
        const b = json();
        const ttl = Math.max(1, Math.min(604800, Number(b.expiresIn) || 60));
        const paths = Array.isArray(b.paths) ? b.paths.map(String) : [];
        const out = [];
        for (const p of paths) {
          const ok = files.has(`${bucket}/${p}`) && (await canSelect(w, bucket, p));
          out.push(ok ? { path: p, signedURL: `/object/sign/${bucket}/${p}?token=${sign({ k: 'read', b: bucket, n: p, x: Math.floor(Date.now() / 1000) + ttl })}`, error: null }
            : { path: p, signedURL: null, error: 'Either the object does not exist or you do not have access to it' });
        }
        return { status: 200, body: out };
      }
      const name = objectName(seg.slice(3));
      if (m === 'POST') {
        const ttl = Math.max(1, Math.min(604800, Number(json().expiresIn) || 60));
        if (!files.has(`${bucket}/${name}`) || !(await canSelect(w, bucket, name))) throw storageError(400, 'not_found', 'Object not found');
        return { status: 200, body: { signedURL: `/object/sign/${bucket}/${name}?token=${sign({ k: 'read', b: bucket, n: name, x: Math.floor(Date.now() / 1000) + ttl })}` } };
      }
      if (m === 'GET') {
        const f = files.get(`${bucket}/${name}`);
        if (!f || !verifyToken(url.searchParams.get('token') ?? '', 'read', bucket, name)) throw storageError(400, 'InvalidSignature', 'The signature is invalid or has expired');
        return { status: 200, raw: f.bytes, headers: { 'content-type': f.mime, 'cache-control': 'private, max-age=3600' } };
      }
    }
    // Download: GET /object/:bucket/:name or /object/authenticated/:bucket/:name ; direct upload: POST /object/:bucket/:name
    const off = route === 'authenticated' ? 2 : 1;
    const bucket = seg[off] ?? '';
    if (m === 'DELETE' && seg.length === off + 1) {
      const prefixes = Array.isArray(json().prefixes) ? (json().prefixes as unknown[]).map(String) : [];
      const rows = await objectRows(w, 'delete from storage.objects where bucket_id = $1 and name = any($2) returning name, bucket_id', [bucket, prefixes]);
      for (const r of rows) files.delete(`${bucket}/${String(r.name)}`);
      return { status: 200, body: rows.map((r) => ({ name: r.name, bucket_id: r.bucket_id })) };
    }
    const name = objectName(seg.slice(off + 1));
    if (m === 'GET') {
      const f = files.get(`${bucket}/${name}`);
      if (w.role === 'anon' || !f || !(await canSelect(w, bucket, name))) throw storageError(400, 'not_found', 'Object not found');
      return { status: 200, raw: f.bytes, headers: { 'content-type': f.mime } };
    }
    if (m === 'POST' && w.role !== 'anon') return putObject(w, bucket, name, req, raw);
    throw storageError(400, 'InvalidRequest', 'unsupported storage call');
  }

  async function handle(req: IncomingMessage): Promise<Result> {
    const url = new URL(req.url ?? '/', 'http://local');
    const w = who(req);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const buf = Buffer.concat(chunks);
    if (req.method === 'OPTIONS') return { status: 204 };
    if (url.pathname.startsWith('/storage/v1/')) return storage(req, w, url, buf);
    const raw = buf.toString('utf8');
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

  /* Browsers call Storage directly (signed uploads and signed photo URLs), like the hosted API allows. */
  const cors = (req: IncomingMessage): Record<string, string> => ({
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': String(req.headers['access-control-request-headers'] ?? 'authorization, apikey, content-type, x-upsert, cache-control, x-client-info'),
    'access-control-max-age': '600',
  });
  const listener = (req: IncomingMessage, res: ServerResponse) => {
    const w = who(req);
    const storageCall = (req.url ?? '').startsWith('/storage/v1/');
    handle(req).then((r) => {
      if (r.raw) { res.writeHead(r.status, { ...cors(req), ...(r.headers ?? {}), 'content-length': String(r.raw.length) }); res.end(r.raw); return; }
      res.writeHead(r.status, { 'content-type': 'application/json', ...cors(req), ...(r.headers ?? {}) });
      res.end(r.body === undefined || r.status === 204 ? '' : JSON.stringify(r.body));
    }, (e: unknown) => {
      const code = e instanceof HttpError ? e.code : (e as { code?: string }).code;
      const status = e instanceof HttpError ? e.status : storageCall && code === '42501' ? 403 : pgStatus(code, w.role);
      res.writeHead(status, { 'content-type': 'application/json', ...cors(req) });
      const message = e instanceof Error ? e.message : 'error';
      res.end(JSON.stringify(storageCall
        ? { statusCode: String(status), error: code === '42501' ? 'Unauthorized' : code ?? 'error', message: code === '42501' ? 'new row violates row-level security policy' : message }
        : { code: code ?? 'PGRST000', message, details: null, hint: null }));
    });
  };

  return {
    db,
    /** Stored file names (test helper). */
    storedFiles: () => [...files.keys()],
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
