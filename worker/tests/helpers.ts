import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { vi } from 'vitest';
import type { SpawnFn } from '../src/claude.ts';
import type { ContentRow, MediaRow, ProjectRow, ReelItemRow, ReelRow, Rows } from '../src/jobInput.ts';

export const USER = '11111111-1111-4111-8111-111111111111';
export const M1 = '44444444-4444-4444-8444-444444444444';
export const M2 = '55555555-5555-4555-8555-555555555555';
export const PROJECT = '77777777-7777-4777-8777-777777777777';
export const CONTENT = '88888888-8888-4888-8888-888888888888';
export const REEL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
/** Another user. */
export const OTHER = '22222222-2222-4222-8222-222222222222';

export const project = {
  info: { name: 'IG', creatorName: 'Ilinca Pavel', platform: 'instagram', followers: 690, country: 'RO', primaryLanguage: 'ro', accountStatus: 'growing' },
  profile: { enjoy: 'alerg si inot' }, audience: { ideal: 'mame tinere' }, objectives: {}, extra: '',
};
export const story = { story: 'Azi la 6 am fost la bazin desi n-aveam chef.' };
export const media = (ids = [M1, M2]) => ids.map((mediaId) => ({ mediaId, mimeType: 'image/jpeg' as const }));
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


/* ---------- database rows (what the worker builds a job's input from) ---------- */

type Ctx = { info: { name: string; creatorName: string; platform: string; followers: number | null; country: string; primaryLanguage: string; accountStatus: string }; profile: object; audience: object; objectives: object; extra: string };
export const projectRow = (p: Ctx = project, over: Partial<ProjectRow> = {}): ProjectRow => ({
  id: PROJECT, user_id: USER, name: p.info.name, creator_name: p.info.creatorName, platform: p.info.platform, followers: p.info.followers,
  country: p.info.country, primary_language: p.info.primaryLanguage, account_status: p.info.accountStatus,
  profile: p.profile, audience: p.audience, objectives: p.objectives, extra: p.extra, followups: [], default_look_id: null, ...over,
});
export const angle = { id: 'story', name: 'Povestea', approach: 'storytelling', objective: 'trust', line: 'Ora 6.', why: '', weak: false, better: '', betterId: '', repeat: '' };
export const contentRow = (over: Partial<ContentRow> = {}): ContentRow => ({
  id: CONTENT, user_id: USER, project_id: PROJECT, title: 'Bazin', format: 'ig-carousel', story, chosen_angle: angle, look_id: null, ...over,
});
export const folder = `${USER}/${PROJECT}/${CONTENT}`;
export const mediaRow = (id: string, position: number, over: Partial<MediaRow> = {}): MediaRow => ({
  id, user_id: USER, content_project_id: CONTENT, kind: 'image', mime_type: 'image/jpeg', storage_path: `${folder}/${id}.jpg`,
  preview_path: null, position, analysis: null, ...over,
});

export const reelRow = (over: Partial<ReelRow> = {}): ReelRow => ({
  id: REEL, user_id: USER, project_id: PROJECT, topic: 'Inot la 6 dimineata', video_notes: 'Intru in apa rece, apoi zambesc.', audience: 'mame ocupate',
  tones: ['funny', 'direct'], tone_note: '', goal: 'save', ...over,
});
export const reelItem = (id: string, kind: 'hook' | 'description', position: number, over: Partial<ReelItemRow> = {}): ReelItemRow => ({
  id, user_id: USER, reel_id: REEL, kind, position, text: `${kind} ${position}`, spoken: '', cta: '', saved: false, ...over,
});

type Tables = {
  projects?: ProjectRow[]; content?: ContentRow[]; media?: MediaRow[]; reels?: ReelRow[]; reelItems?: ReelItemRow[];
  strategies?: { user_id: string; project_id: string; status: string; sections: unknown }[];
  looks?: { id: string; user_id: string; project_id: string; name: string }[];
};
/** An in-memory database that filters on user_id like the real queries do. Defaults: one project, post and two photos. */
export function memoryRows(t: Tables = {}): Rows {
  const projects = t.projects ?? [projectRow()];
  const content = t.content ?? [contentRow()];
  const mediaRows = t.media ?? [mediaRow(M1, 0), mediaRow(M2, 1)];
  return {
    project: async (u, id) => projects.find((p) => p.user_id === u && p.id === id) ?? null,
    approvedStrategy: async (u, pid) => (t.strategies ?? []).find((s) => s.user_id === u && s.project_id === pid && s.status === 'approved') ?? null,
    content: async (u, id) => content.find((c) => c.user_id === u && c.id === id) ?? null,
    media: async (u, cid) => mediaRows.filter((m) => m.user_id === u && m.content_project_id === cid),
    recentContent: async (u, pid, limit) => content.filter((c) => c.user_id === u && c.project_id === pid).slice(0, limit),
    looks: async (u, pid, ids) => (t.looks ?? []).filter((l) => l.user_id === u && l.project_id === pid && ids.includes(l.id)),
    reel: async (u, id) => (t.reels ?? [reelRow()]).find((r) => r.user_id === u && r.id === id) ?? null,
    reelItems: async (u, rid) => (t.reelItems ?? []).filter((i) => i.user_id === u && i.reel_id === rid),
  };
}
