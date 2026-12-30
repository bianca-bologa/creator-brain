import { describe, expect, it } from 'vitest';
import { childEnv, claudeArgs, parseStreamOutput, runClaude } from '../src/claude.ts';
import { fakeSpawn } from './helpers.ts';

const ok = (out: unknown) => [
  JSON.stringify({ type: 'system', subtype: 'init', tools: ['StructuredOutput'] }),
  'not json',
  JSON.stringify({ type: 'result', subtype: 'success', is_error: false, structured_output: out }),
].join('\n');

describe('claudeArgs', () => {
  it('isolates the CLI: no tools, no MCP, no settings, safe mode, fixed system prompt, schema', () => {
    const a = claudeArgs({ model: 'sonnet', schema: { type: 'object' }, system: 'SYS' });
    const after = (flag: string) => a[a.indexOf(flag) + 1];
    expect(a[0]).toBe('-p');
    expect(after('--tools')).toBe('');
    expect(after('--setting-sources')).toBe('');
    expect(after('--input-format')).toBe('stream-json');
    expect(after('--output-format')).toBe('stream-json');
    expect(after('--json-schema')).toBe('{"type":"object"}');
    expect(after('--system-prompt')).toBe('SYS');
    expect(after('--model')).toBe('sonnet');
    expect(after('--permission-mode')).toBe('dontAsk');
    for (const f of ['--strict-mcp-config', '--safe-mode', '--no-session-persistence', '--disable-slash-commands']) expect(a).toContain(f);
    expect(a).not.toContain('--mcp-config');
    expect(a).not.toContain('--dangerously-skip-permissions');
    expect(a).not.toContain('--add-dir');
  });
});

describe('childEnv', () => {
  it('drops the worker secrets and everything not needed', () => {
    const env = childEnv({ PATH: '/bin', HOME: '/Users/x', SUPABASE_SECRET_KEY: 'sb_secret_x', SUPABASE_URL: 'u', ANTHROPIC_API_KEY: 'k', NODE_OPTIONS: '--inspect' });
    expect(env.PATH).toBe('/bin');
    expect(env.HOME).toBe('/Users/x');
    expect(Object.keys(env).some((k) => /SUPABASE|ANTHROPIC|NODE_OPTIONS/.test(k))).toBe(false);
  });
});

describe('parseStreamOutput', () => {
  it('returns structured_output from the result line', () => {
    expect(parseStreamOutput(ok({ color: 'red' }))).toEqual({ color: 'red' });
  });
  it('maps errors, rate limits and missing output', () => {
    expect(() => parseStreamOutput('')).toThrow('cli_failed');
    expect(() => parseStreamOutput(JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true }))).toThrow('cli_failed');
    expect(() => parseStreamOutput(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'text only' }))).toThrow('invalid_output');
    const limited = [JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }), JSON.stringify({ type: 'result', is_error: true })].join('\n');
    expect(() => parseStreamOutput(limited)).toThrow('rate_limited');
    expect(() => parseStreamOutput(JSON.stringify({ type: 'result', is_error: true, api_error_status: 429 }))).toThrow('rate_limited');
  });
});

describe('runClaude (spawn mocked, the real CLI is never run)', () => {
  it('writes the message to stdin in an empty temp dir and returns the result', async () => {
    const { spawn, calls } = fakeSpawn(ok({ a: 1 }));
    const r = await runClaude({ bin: 'claude', args: ['-p'], stdin: '{"type":"user"}\n', timeoutMs: 5000, env: { PATH: '/bin', SUPABASE_SECRET_KEY: 's' }, spawn });
    expect(r).toEqual({ a: 1 });
    expect(calls[0]?.stdin).toBe('{"type":"user"}\n');
    expect(calls[0]?.cwd).toMatch(/cb-job-/);
    expect(calls[0]?.env.SUPABASE_SECRET_KEY).toBeUndefined();
  });
  it('kills the process and fails with timeout', async () => {
    const { spawn } = fakeSpawn(null);
    await expect(runClaude({ bin: 'claude', args: [], stdin: '', timeoutMs: 50, env: {}, spawn })).rejects.toThrow('timeout');
  });
  it('aborts on shutdown', async () => {
    const { spawn } = fakeSpawn(null);
    const ac = new AbortController();
    const p = runClaude({ bin: 'claude', args: [], stdin: '', timeoutMs: 10_000, env: {}, spawn, signal: ac.signal });
    setTimeout(() => ac.abort(), 20);
    await expect(p).rejects.toThrow('worker_shutdown');
  });
  it('reports a missing CLI', async () => {
    const { spawn } = fakeSpawn(null, { error: 'ENOENT' });
    await expect(runClaude({ bin: 'nope', args: [], stdin: '', timeoutMs: 1000, env: {}, spawn })).rejects.toThrow('cli_not_found');
  });
});
