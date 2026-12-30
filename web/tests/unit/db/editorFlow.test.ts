/* Editor and export on real Postgres (PGlite with the migrations and RLS) through supabase-js and the fake
   PostgREST + Storage: per-slide style overrides (validated, owner-scoped, read back), "apply to all", reset,
   switching the look, the export sources (signed URLs of the ORIGINALS, never the previews, only for the owner),
   recording an export (status + exported_at, kept by a regeneration), the Studio list, and resuming at the editor. */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resumeHref } from '@/lib/content';
import { effectiveStyle } from '@/lib/editor';
import { STARTERS } from '@/lib/looks/blocks';
import type { AuthedContext } from '@/server/auth/session';
import { getContent, listGenerated, listMedia } from '@/server/repositories/content';
import { createLook } from '@/server/repositories/looks';
import { createProject } from '@/server/repositories/projects';
import { confirmUpload, createOrResumeDraft, loadStudio, patchContent, prepareUploads, resumeInfoOf, submitStory } from '@/server/services/content';
import { editGenerated, loadGenerated, regenerate, runAngles, startGenerate } from '@/server/services/contentAi';
import { exportSources, loadEditor, recordExport } from '@/server/services/editor';
import type { Database } from '@/types/db';
import { createFakeSupabase, fakeToken } from '../../support/fakeSupabase';
import { workerInputs } from '../../support/workerInput';

const A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };
const B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' };
const SERVICE = 'sb_secret_test_only_000000000000';
const PUBLISHABLE = 'sb_publishable_test_only_0000';
const jpeg = (tag: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, 72, 0, 72, tag, 0, 0xff, 0xd9]);

let server: Server;
let fake: Awaited<ReturnType<typeof createFakeSupabase>>;
let url: string;
let ctxA: AuthedContext, ctxB: AuthedContext, worker: SupabaseClient;
let projectId: string, contentId: string;
const originals = new Map<string, Buffer>();

async function workerCompletes(kind: string, data: (input: Record<string, unknown>, files: { mediaId: string; path: string }[]) => Record<string, unknown>) {
  const { data: claimed, error } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
  if (error) throw new Error(error.message);
  const job = (claimed as (Parameters<ReturnType<typeof workerInputs>>[0] & { id: string; lang: string; input: unknown })[])[0]!;
  expect(job.kind).toBe(kind);
  expect(job.input).toEqual({}); // the app enqueues ids only; the worker reads the rest
  const built = await workerInputs(url, SERVICE)(job);
  const input = built.input as Record<string, unknown>;
  const basis = kind === 'angles' ? { basis: { story: (input.story as { story: string }).story } } : {};
  const done = await worker.rpc('complete_ai_job', { p_id: job.id, p_worker: 'test-mac', p_result: { mode: 'mock', model: null, lang: job.lang, data: data(input, built.files), ...basis } });
  expect(done.data).toBe(true);
  return job;
}
type Ref = { mediaId: string };
const generated = (tag: string) => (input: Record<string, unknown>) => {
  const media = input.media as Ref[];
  return {
    hooks: [1, 2, 3, 4, 5].map((i) => ({ text: `${tag} deschidere ${i}`, type: 'curiosity', why: 'De ce.' })),
    slides: media.map((m, i) => ({ mediaId: m.mediaId, role: i === 0 ? 'hook' : 'context', heading: `${tag} slide ${i + 1}`, body: '' })),
    captions: [{ kind: 'short', text: 'scurt' }, { kind: 'story', text: 'poveste' }, { kind: 'community', text: 'comunitate' }],
    ctas: [{ type: 'question', text: 'Tu?' }, { type: 'save', text: 'Salveaza.' }, { type: 'share', text: 'Povesteste.' }],
    hashtags: ['#inot'], keywords: ['inot'],
  };
};

beforeAll(async () => {
  fake = await createFakeSupabase({ users: [A, B], serviceKey: SERVICE });
  server = await fake.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
  const client = (u: typeof A) => createClient<Database>(url, PUBLISHABLE, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${fakeToken(u)}` } },
  });
  ctxA = { db: client(A), user: A };
  ctxB = { db: client(B), user: B };
  worker = createClient(url, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  projectId = (await createProject(ctxA.db, A.id, { name: 'Ilinca IG', creatorName: 'Ilinca Pavel' })).id;

  /* A post with three photos (original and preview differ), a story, angles and generated slides. */
  contentId = (await createOrResumeDraft(ctxA, projectId, { format: 'ig-carousel' }, 'ro')).id;
  const files = [1, 2, 3].map((i) => ({ name: `0${i}.jpg`, type: 'image/jpeg', size: jpeg(i).length, width: 1080, height: 1350, preview: true }));
  const { tickets } = await prepareUploads(ctxA, contentId, { files });
  for (const [i, t] of tickets.entries()) {
    const put = (u: string, b: Buffer) => fetch(u, { method: 'PUT', body: new Uint8Array(b), headers: { 'content-type': 'image/jpeg', 'x-upsert': 'false', apikey: PUBLISHABLE } });
    await put(t.original, jpeg(i + 1));
    await put(t.preview!, jpeg(100 + i));
    const m = await confirmUpload(ctxA, contentId, { ...files[i], mediaId: t.mediaId });
    originals.set(m.id, jpeg(i + 1));
  }
  await patchContent(ctxA, contentId, { story: { story: 'Pozele sunt de azi-dimineata, de la bazin. N-aveam chef.' } });
  await submitStory(ctxA, contentId);
  await runAngles(ctxA, contentId, { skipAnalysis: false }, 'ro');
  await workerCompletes('image_analysis', (input) => ({
    images: (input.media as Ref[]).map((m) => ({ mediaId: m.mediaId, summary: 'Apa.', subjects: ['bazin'], brightness: 'mid', tone: 'cool', calmArea: 'top', cautions: [] })),
    suggestedOrder: (input.media as Ref[]).map((m) => m.mediaId),
  }));
  await runAngles(ctxA, contentId, {}, 'ro');
  await workerCompletes('angles', () => ({ angles: [
    { id: 'story', name: 'Poveste', approach: 'storytelling', objective: 'trust', line: '6:00.', why: 'Concret.', weak: false, better: '', betterId: '', repeat: '' },
    { id: 'humour', name: 'Umor', approach: 'humour', objective: 'attention', line: '5:45.', why: 'Lejer.', weak: false, better: '', betterId: '', repeat: '' },
    { id: 'community', name: 'Comunitate', approach: 'community', objective: 'engagement', line: 'Mame.', why: 'Grup.', weak: false, better: '', betterId: '', repeat: '' },
    { id: 'quote', name: 'Citat', approach: 'motivation', objective: 'attention', line: 'Disciplina.', why: 'Generic.', weak: true, better: 'Povestea e mai buna.', betterId: 'story', repeat: '' },
  ] }));
  await runAngles(ctxA, contentId, {}, 'ro');
  await startGenerate(ctxA, contentId, { angleId: 'story' }, 'ro');
  await workerCompletes('generate', generated('v1'));
  await loadGenerated(ctxA, contentId);
});
afterAll(async () => { server?.close(); await fake?.close(); });

describe('editor', () => {
  it('a generated post resumes at the editor', async () => {
    const c = await getContent(ctxA.db, A.id, contentId);
    expect(resumeHref(resumeInfoOf(c, 3))).toBe(`/studio/${contentId}/editor`);
  });

  it('loads slides, looks and the creator for the editor and preview', async () => {
    const l1 = await createLook(ctxA.db, A.id, projectId, { name: 'Bold', templateId: 'bold-typography', parts: STARTERS[1]!.parts, style: STARTERS[1]!.style });
    await createLook(ctxA.db, A.id, projectId, { name: 'Diary', templateId: 'personal-diary', parts: STARTERS[9]!.parts, style: STARTERS[9]!.style });
    await patchContent(ctxA, contentId, { lookId: l1.id });
    const st = await loadEditor(ctxA, contentId);
    expect(st.generated.slides).toHaveLength(3);
    expect(st.generated.slides.every((s) => JSON.stringify(s.style) === '{}')).toBe(true);
    expect(st.looks.map((l) => l.name).sort()).toEqual(['Bold', 'Diary']);
    expect(st.look.id).toBe(l1.id);
    expect(st.creatorName).toBe('Ilinca Pavel');
    expect(st.media.every((m) => !('storagePath' in m) && !('previewPath' in m))).toBe(true);
    await expect(loadEditor(ctxB, contentId)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('saves one slide\'s own style; the other slides are unchanged; bad styles are refused', async () => {
    const g = await listGenerated(ctxA.db, A.id, contentId);
    const [s1, s2, s3] = g.slides;
    await editGenerated(ctxA, contentId, { kind: 'slideStyle', id: s2!.id, style: { headSize: 120, colorText: '#FF0000', offsetY: -10, align: 'center' } });
    await editGenerated(ctxA, contentId, { kind: 'slide', id: s2!.id, heading: 'Am *inotat* oricum', body: 'La 6.' });
    const after = await listGenerated(ctxA.db, A.id, contentId);
    expect(after.slides[1]).toMatchObject({ heading: 'Am *inotat* oricum', body: 'La 6.', style: { headSize: 120, colorText: '#ff0000', offsetY: -10, align: 'center' } });
    expect(after.slides[0]!.style).toEqual({});
    expect(after.slides[2]!.style).toEqual({});
    for (const style of [{ headSize: 999 }, { evil: 1 }, { colorText: 'red' }, { fontPrimary: 'url(javascript:x)' }, { offsetY: 99 }]) {
      await expect(editGenerated(ctxA, contentId, { kind: 'slideStyle', id: s1!.id, style })).rejects.toThrow();
    }
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[0]!.style).toEqual({});
    /* Someone else, or a slide id of nothing, is not found; the stored style is untouched. */
    await expect(editGenerated(ctxB, contentId, { kind: 'slideStyle', id: s3!.id, style: { headSize: 50 } })).rejects.toMatchObject({ code: 'not_found' });
    await expect(editGenerated(ctxA, contentId, { kind: 'slideStyle', id: '99999999-9999-4999-8999-999999999999', style: {} })).rejects.toMatchObject({ code: 'not_found' });
    const direct = await ctxB.db.from('slides').update({ style: { headSize: 50 } }).eq('id', s3!.id).select('id');
    expect(direct.data ?? []).toEqual([]);
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[2]!.style).toEqual({});
  });

  it('a style written around the app is read leniently (invalid keys dropped)', async () => {
    const g = await listGenerated(ctxA.db, A.id, contentId);
    const raw = await ctxA.db.from('slides').update({ style: { headSize: 999, align: 'right', junk: true } }).eq('id', g.slides[0]!.id).select('id');
    expect(raw.error).toBeNull();
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[0]!.style).toEqual({ align: 'right' });
    await editGenerated(ctxA, contentId, { kind: 'slideStyle', id: g.slides[0]!.id, style: {} });
  });

  it('"apply to all" copies the slide\'s changes to every slide and keeps texts; reset follows the look again', async () => {
    const g = await listGenerated(ctxA.db, A.id, contentId);
    await editGenerated(ctxA, contentId, { kind: 'slideStyle', id: g.slides[2]!.id, style: { textBg: 'box' } });
    await editGenerated(ctxA, contentId, { kind: 'styleToAll', id: g.slides[1]!.id });
    const after = await listGenerated(ctxA.db, A.id, contentId);
    const src = { headSize: 120, colorText: '#ff0000', offsetY: -10, align: 'center' };
    expect(after.slides[0]!.style).toEqual(src);
    expect(after.slides[1]!.style).toEqual(src);
    expect(after.slides[2]!.style).toEqual({ textBg: 'box', ...src });
    expect(after.slides.map((s) => s.heading)).toEqual(g.slides.map((s) => s.heading));
    await expect(editGenerated(ctxB, contentId, { kind: 'styleToAll', id: g.slides[1]!.id })).rejects.toMatchObject({ code: 'not_found' });
    await editGenerated(ctxA, contentId, { kind: 'slideStyle', id: g.slides[0]!.id, style: {} });
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[0]!.style).toEqual({});
  });

  it('switching the look keeps each slide\'s own changes; the Studio thumbnail uses both', async () => {
    const st = await loadEditor(ctxA, contentId);
    const diary = st.looks.find((l) => l.name === 'Diary')!;
    await patchContent(ctxA, contentId, { lookId: diary.id });
    const st2 = await loadEditor(ctxA, contentId);
    expect(st2.look.id).toBe(diary.id);
    expect(st2.generated.slides[1]!.style.headSize).toBe(120);
    expect(effectiveStyle(st2.look.style, st2.generated.slides[1]!.style).fontPrimary).toBe(diary.style.fontPrimary);
    await expect(patchContent(ctxB, contentId, { lookId: diary.id })).rejects.toMatchObject({ code: 'not_found' });
    const item = (await loadStudio(ctxA, projectId)).find((x) => x.id === contentId)!;
    expect(item.thumb?.style.fontPrimary).toBe(diary.style.fontPrimary); // slide 1 has no own changes now
  });
});

describe('export', () => {
  it('gives fresh signed URLs of the ORIGINAL photos, in slide order, to the owner only', async () => {
    const sources = await exportSources(ctxA, contentId);
    const g = await listGenerated(ctxA.db, A.id, contentId);
    expect(sources.map((s) => s.slideId)).toEqual(g.slides.map((s) => s.id));
    const media = await listMedia(ctxA.db, A.id, contentId);
    for (const [i, s] of sources.entries()) {
      expect(s.url).toBeTruthy();
      const path = decodeURIComponent(new URL(s.url!).pathname.replace(/^\/storage\/v1\/object\/sign\/media\//, ''));
      const m = media.find((x) => x.id === g.slides[i]!.mediaId)!;
      expect(path).toBe(m.storagePath);
      expect(path.endsWith('.preview.jpg')).toBe(false);
      const bytes = Buffer.from(await (await fetch(s.url!)).arrayBuffer());
      expect(bytes.equals(originals.get(m.id)!)).toBe(true);
    }
    await expect(exportSources(ctxB, contentId)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('exporting never changes the stored originals', async () => {
    for (const m of await listMedia(ctxA.db, A.id, contentId)) {
      const { data } = await ctxA.db.storage.from('media').download(m.storagePath);
      expect(Buffer.from(await data!.arrayBuffer()).equals(originals.get(m.id)!)).toBe(true);
    }
  });

  it('records an export (status and time), shows it in the Studio list, and a regeneration keeps it', async () => {
    await expect(recordExport(ctxB, contentId)).rejects.toMatchObject({ code: 'not_found' });
    const before = Date.now();
    const c = await recordExport(ctxA, contentId);
    expect(c.status).toBe('exported');
    expect(new Date(c.exportedAt!).getTime()).toBeGreaterThanOrEqual(before - 5000);
    const item = (await loadStudio(ctxA, projectId)).find((x) => x.id === contentId)!;
    expect(item).toMatchObject({ status: 'exported', exportedAt: c.exportedAt });
    await regenerate(ctxA, contentId, 'ro');
    await workerCompletes('generate', generated('v2'));
    const st = await loadGenerated(ctxA, contentId);
    expect(st.generated.slides[0]!.heading).toBe('v2 deschidere 1');
    expect(st.content.status).toBe('exported');
    expect(resumeHref(resumeInfoOf(st.content, 3))).toBe(`/studio/${contentId}/editor`);
  });

  it('a post without generated slides has nothing to export', async () => {
    const other = await createOrResumeDraft(ctxA, projectId, {}, 'ro');
    await expect(exportSources(ctxA, other.id)).rejects.toMatchObject({ code: 'conflict' });
    await expect(recordExport(ctxA, other.id)).rejects.toMatchObject({ code: 'conflict' });
  });
});
