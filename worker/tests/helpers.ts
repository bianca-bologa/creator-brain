import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { vi } from 'vitest';
import type { SpawnFn } from '../src/claude.ts';

export const USER = '11111111-1111-4111-8111-111111111111';
export const M1 = '44444444-4444-4444-8444-444444444444';
export const M2 = '55555555-5555-4555-8555-555555555555';

export const project = {
  info: { name: 'IG', creatorName: 'Ilinca Pavel', platform: 'instagram', followers: 690, country: 'RO', primaryLanguage: 'ro', accountStatus: 'growing' },
  profile: { enjoy: 'alerg si inot' }, audience: { ideal: 'mame tinere' }, objectives: {}, extra: '',
};
export const story = { story: 'Azi la 6 am fost la bazin desi n-aveam chef.' };
export const media = (ids = [M1, M2]) => ids.map((mediaId, i) => ({ mediaId, storagePath: `${USER}/p/c/${i}.jpg`, mimeType: 'image/jpeg' as const }));
export const anglesInput = (over: Record<string, unknown> = {}) => ({
  project, strategy: null, format: 'ig-carousel', story, imageSummaries: [], recent: [], ...over,
});
export const generateInput = (ids = [M1, M2]) => ({
  project, strategy: null, format: 'ig-carousel', story, angle: { name: 'Povestea', approach: 'storytelling', objective: 'trust', line: 'Ora 6.' },
  lookName: null, media: media(ids),
});
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

/** A fake child process: records stdin, then prints `stdout` (or nothing when hang). */
export function fakeSpawn(stdout: string | null, opts: { error?: string } = {}) {
  const calls: { cmd: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; stdin: string }[] = [];
  const spawn: SpawnFn = (cmd, args, o) => {
    const child = new EventEmitter() as EventEmitter & { stdin: PassThrough; stdout: PassThrough; stderr: PassThrough; kill: (s: string) => void; exitCode: number | null };
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.exitCode = null;
    const rec = { cmd, args, cwd: o.cwd, env: o.env, stdin: '' };
    calls.push(rec);
    child.stdin.on('data', (d) => { rec.stdin += d.toString(); });
    child.kill = vi.fn(() => { child.exitCode = 143; setImmediate(() => child.emit('close', 143)); });
    setImmediate(() => {
      if (opts.error) { child.emit('error', Object.assign(new Error('x'), { code: opts.error })); return; }
      if (stdout === null) return;
      child.stdout.write(stdout);
      child.exitCode = 0;
      child.emit('close', 0);
    });
    return child as never;
  };
  return { spawn, calls };
}

