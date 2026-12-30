/* Runs one `claude -p` call, as isolated as the CLI allows:
   --tools ""                no built-in tools (the CLI only adds its internal StructuredOutput tool for --json-schema)
   --strict-mcp-config       no MCP servers (none are passed)
   --setting-sources ""      no user/project/local settings
   --safe-mode               no CLAUDE.md, skills, plugins, hooks or custom agents; subscription auth still works
                             (--bare would, but it refuses OAuth/subscription sign-in)
   --disable-slash-commands, --no-session-persistence, --permission-mode dontAsk
   --system-prompt           our fixed instructions replace the default coding-agent prompt
   --json-schema             the only accepted answer is structured output matching the job's result schema
   The process gets an empty temporary working directory and a minimal environment without the worker's secrets.
   Arguments are passed as an array (no shell), so nothing in them is interpreted. */
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JobError } from './errors.ts';

export type SpawnFn = (cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv; stdio: ['pipe', 'pipe', 'pipe'] }) => ChildProcess;

export function claudeArgs(o: { model: string; schema: Record<string, unknown>; system: string }): string[] {
  return [
    '-p',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--json-schema', JSON.stringify(o.schema),
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--safe-mode',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--permission-mode', 'dontAsk',
    '--system-prompt', o.system,
    '--model', o.model,
  ];
}

/** Only what the CLI needs to find itself and the signed-in subscription (macOS keychain via HOME/USER). */
export function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const keep = ['PATH', 'HOME', 'USER', 'LOGNAME', 'TMPDIR', 'SHELL', '__CF_USER_TEXT_ENCODING'];
  const out: NodeJS.ProcessEnv = { LANG: 'en_US.UTF-8', DISABLE_AUTOUPDATER: '1' };
  for (const k of keep) if (env[k] !== undefined) out[k] = env[k];
  return out;
}

const MAX_STDOUT = 8 * 1024 * 1024;

type ResultLine = { type: 'result'; subtype?: string; is_error?: boolean; structured_output?: unknown; api_error_status?: number | null; result?: unknown };

/** Finds the final result in stream-json output. Throws JobError. */
export function parseStreamOutput(stdout: string): unknown {
  let result: ResultLine | null = null;
  let rateLimited = false;
  for (const raw of stdout.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('{')) continue;
    let o: { type?: string; rate_limit_info?: { status?: string } };
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === 'rate_limit_event' && o.rate_limit_info?.status === 'rejected') rateLimited = true;
    if (o.type === 'result') result = o as ResultLine;
  }
  if (!result) throw new JobError(rateLimited ? 'rate_limited' : 'cli_failed');
  if (result.api_error_status === 429 || (result.is_error && rateLimited)) throw new JobError('rate_limited');
  if (result.is_error || result.subtype !== 'success') throw new JobError('cli_failed');
  if (result.structured_output === undefined || result.structured_output === null) throw new JobError('invalid_output');
  return result.structured_output;
}

export async function runClaude(o: {
  bin: string; args: string[]; stdin: string; timeoutMs: number; env: NodeJS.ProcessEnv;
  spawn?: SpawnFn; signal?: AbortSignal;
}): Promise<unknown> {
  const cwd = await mkdtemp(join(tmpdir(), 'cb-job-'));
  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = (o.spawn ?? (nodeSpawn as unknown as SpawnFn))(o.bin, o.args, { cwd, env: childEnv(o.env), stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let size = 0;
      let settled = false;
      const finish = (err: JobError | null, value = '') => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        o.signal?.removeEventListener('abort', onAbort);
        if (err) reject(err); else resolve(value);
      };
      const kill = () => {
        child.kill('SIGTERM');
        setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 5000).unref();
      };
      const timer = setTimeout(() => { kill(); finish(new JobError('timeout')); }, o.timeoutMs);
      const onAbort = () => { kill(); finish(new JobError('worker_shutdown')); };
      o.signal?.addEventListener('abort', onAbort);

      child.stdout?.on('data', (d: Buffer) => {
        size += d.length;
        if (size > MAX_STDOUT) { kill(); finish(new JobError('cli_failed')); return; }
        out += d.toString('utf8');
      });
      child.stderr?.on('data', () => { /* not logged: it can echo input */ });
      child.on('error', (e: NodeJS.ErrnoException) => finish(new JobError(e.code === 'ENOENT' ? 'cli_not_found' : 'cli_failed')));
      child.on('close', () => finish(null, out));
      child.stdin?.on('error', () => { /* the CLI may exit before reading everything */ });
      child.stdin?.end(o.stdin);
    });
    return parseStreamOutput(stdout);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
