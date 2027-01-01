/* Replacing photos on real Postgres (PGlite with the migrations and RLS) through supabase-js and the fake PostgREST +
   Storage: a slide shows another photo of its post (the two slides swap, the list order follows, text/role/style
   stay), an uploaded photo replaces a photo of the list or one slide's photo (new row at the same place, no analysis,
   slides follow, old row and files removed), at the 10-photo limit too, a failed insert puts the old photo back, and
   nobody can point a slide at another post's or another user's photo or replace someone else's. */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseMediaPath } from '@/lib/content';
import type { AuthedContext } from '@/server/auth/session';
import type * as Repo from '@/server/repositories/content';
import { listGenerated, listMedia } from '@/server/repositories/content';
import { createProject } from '@/server/repositories/projects';
import { confirmUpload, createOrResumeDraft, patchContent, prepareUploads, removeMedia, submitStory } from '@/server/services/content';
import { editGenerated, loadGenerated, runAngles, startGenerate } from '@/server/services/contentAi';
import { confirmReplace, prepareReplace, setSlidePhoto } from '@/server/services/replace';
import type { Database } from '@/types/db';
import { createFakeSupabase, fakeToken } from '../../support/fakeSupabase';
import { workerInputs } from '../../support/workerInput';

/* insertMedia can be made to fail once, to check that a replacement at the limit puts the old photo back. */
const failing = vi.hoisted(() => ({ next: false }));
vi.mock('@/server/repositories/content', async (importOriginal) => {
  const real = await importOriginal<typeof Repo>();
  return {
    ...real,
    insertMedia: (async (...args: Parameters<typeof real.insertMedia>) => {
      if (failing.next) { failing.next = false; throw new Error('insert failed'); }
      return real.insertMedia(...args);
    }) as typeof real.insertMedia,
  };
});

const A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };
const B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' };
const SERVICE = 'sb_secret_test_only_000000000000';
const PUBLISHABLE = 'sb_publishable_test_only_0000';
const jpeg = (tag: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, 72, 0, 72, tag, 0, 0xff, 0xd9]);
const spec = (i: number, o: { type?: string; preview?: boolean } = {}) =>
  ({ name: `0${i}.jpg`, type: o.type ?? 'image/jpeg', size: jpeg(i).length, width: 1080, height: 1350, preview: o.preview ?? true });

let server: Server;
let fake: Awaited<ReturnType<typeof createFakeSupabase>>;
let url: string;
let ctxA: AuthedContext, ctxB: AuthedContext, worker: SupabaseClient;
let projectId: string, contentId: string, otherPostId: string, otherPostMedia: string, bMedia: string;

const put = (u: string, b: Buffer, type = 'image/jpeg') => fetch(u, { method: 'PUT', body: new Uint8Array(b), headers: { 'content-type': type, 'x-upsert': 'false', apikey: PUBLISHABLE } });
const stored = (mediaId: string) => fake.storedFiles().filter((n) => n.includes(mediaId));

async function upload(ctx: AuthedContext, postId: string, n: number): Promise<string[]> {
  const files = Array.from({ length: n }, (_, i) => spec(i + 1));
  const { tickets } = await prepareUploads(ctx, postId, { files });
  const ids: string[] = [];
  for (const [i, t] of tickets.entries()) {
    await put(t.original, jpeg(i + 1));
    await put(t.preview!, jpeg(100 + i));
    ids.push((await confirmUpload(ctx, postId, { ...files[i], mediaId: t.mediaId })).id);
  }
  return ids;
}

async function workerCompletes(kind: string, data: (input: Record<string, unknown>) => Record<string, unknown>) {
  const { data: claimed, error } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
  if (error) throw new Error(error.message);
  const job = (claimed as (Parameters<ReturnType<typeof workerInputs>>[0] & { id: string; lang: string })[])[0]!;
  expect(job.kind).toBe(kind);
  const built = await workerInputs(url, SERVICE)(job);
  const input = built.input as Record<string, unknown>;
  const basis = kind === 'angles' ? { basis: { story: (input.story as { story: string }).story } } : {};
  await worker.rpc('complete_ai_job', { p_id: job.id, p_worker: 'test-mac', p_result: { mode: 'mock', model: null, lang: job.lang, data: data(input), ...basis } });
}
type Ref = { mediaId: string };

/** Replaces by uploading a new photo; returns the new media id. */
async function replaceWith(ctx: AuthedContext, target: { kind: 'media'; mediaId: string } | { kind: 'slide'; slideId: string }, tag: number) {
  const { ticket } = await prepareReplace(ctx, contentId, { target, file: spec(tag) });
  await put(ticket.original, jpeg(tag));
  await put(ticket.preview!, jpeg(tag + 100));
  const state = await confirmReplace(ctx, contentId, { target, upload: { ...spec(tag), mediaId: ticket.mediaId } });
  return { id: ticket.mediaId, state, ticket };
}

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

  contentId = (await createOrResumeDraft(ctxA, projectId, { format: 'ig-carousel' }, 'ro')).id;
  await upload(ctxA, contentId, 3);
  await patchContent(ctxA, contentId, { story: { story: 'Pozele sunt de azi-dimineata, de la bazin.' } });
  await submitStory(ctxA, contentId);
  await runAngles(ctxA, contentId, {}, 'ro');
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
  await workerCompletes('generate', (input) => ({
    hooks: [1, 2, 3, 4, 5].map((i) => ({ text: `deschidere ${i}`, type: 'curiosity', why: 'De ce.' })),
    slides: (input.media as Ref[]).map((m, i) => ({ mediaId: m.mediaId, role: i === 0 ? 'hook' : 'context', heading: `slide ${i + 1}`, body: `corp ${i + 1}` })),
    captions: [{ kind: 'short', text: 'scurt' }, { kind: 'story', text: 'poveste' }, { kind: 'community', text: 'comunitate' }],
    ctas: [{ type: 'question', text: 'Tu?' }, { type: 'save', text: 'Salveaza.' }, { type: 'share', text: 'Povesteste.' }],
    hashtags: ['#inot'], keywords: ['inot'],
  }));
  await loadGenerated(ctxA, contentId);
  const g = await listGenerated(ctxA.db, A.id, contentId);
  await editGenerated(ctxA, contentId, { kind: 'slideStyle', id: g.slides[1]!.id, style: { headSize: 120, align: 'center' } });

  /* Another post of A, and a post of B, each with a photo. */
  otherPostId = (await createOrResumeDraft(ctxA, projectId, { format: 'ig-post' }, 'ro')).id;
  otherPostMedia = (await upload(ctxA, otherPostId, 1))[0]!;
  const bProject = (await createProject(ctxB.db, B.id, { name: 'B', creatorName: 'Maya Lind' })).id;
  const bPost = (await createOrResumeDraft(ctxB, bProject, { format: 'ig-post' }, 'en')).id;
  bMedia = (await upload(ctxB, bPost, 1))[0]!;
});
afterAll(async () => { server?.close(); await fake?.close(); });

describe('a slide shows another photo of its post', () => {
  it('swaps the photos of the two slides and their places in the list; text, role and style stay', async () => {
    const before = await listGenerated(ctxA.db, A.id, contentId);
    const media = await listMedia(ctxA.db, A.id, contentId);
    const [s1, s2] = before.slides;
    const state = await setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: s2!.mediaId! });
    const after = await listGenerated(ctxA.db, A.id, contentId);
    expect(after.slides[0]).toMatchObject({ id: s1!.id, mediaId: s2!.mediaId, heading: s1!.heading, body: 'corp 1', role: 'hook', style: {} });
    expect(after.slides[1]).toMatchObject({ id: s2!.id, mediaId: s1!.mediaId, heading: 'slide 2', role: 'context', style: { headSize: 120, align: 'center' } });
    expect((await listMedia(ctxA.db, A.id, contentId)).map((m) => m.id)).toEqual([media[1]!.id, media[0]!.id, media[2]!.id]);
    expect((await loadGenerated(ctxA, contentId)).mediaChanged).toBe(false); // the slides still match the photos
    expect(state.slides.find((s) => s.id === s1!.id)?.mediaId).toBe(s2!.mediaId);
    expect(state.media.every((m) => !('storagePath' in m) && m.previewUrl)).toBe(true);
    /* Picking the photo it already shows changes nothing; swap back. */
    await setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: s2!.mediaId! });
    await setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: s1!.mediaId! });
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides.map((s) => s.mediaId)).toEqual(before.slides.map((s) => s.mediaId));
  });

  it('refuses another post\'s photo, another user\'s photo, someone else\'s post, unknown slides and bad ids', async () => {
    const [s1] = (await listGenerated(ctxA.db, A.id, contentId)).slides;
    const mine = (await listMedia(ctxA.db, A.id, contentId))[1]!.id;
    await expect(setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: otherPostMedia })).rejects.toMatchObject({ code: 'not_found' });
    await expect(setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: bMedia })).rejects.toMatchObject({ code: 'not_found' });
    await expect(setSlidePhoto(ctxB, contentId, { slideId: s1!.id, mediaId: mine })).rejects.toMatchObject({ code: 'not_found' });
    await expect(setSlidePhoto(ctxA, contentId, { slideId: '99999999-9999-4999-8999-999999999999', mediaId: mine })).rejects.toMatchObject({ code: 'not_found' });
    await expect(setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: '../x' })).rejects.toThrow();
    await expect(setSlidePhoto(ctxA, contentId, { slideId: s1!.id, mediaId: mine, extra: 1 })).rejects.toThrow();
    /* Directly through the API (RLS and the composite foreign key): another user's photo cannot be linked. */
    const { error } = await ctxA.db.from('slides').update({ media_asset_id: bMedia }).eq('id', s1!.id);
    expect(error).not.toBeNull();
  });
});

describe('an uploaded photo replaces a photo', () => {
  it('in the photo list: new row at the same place without analysis, the slide follows, old row and files are gone', async () => {
    const media = await listMedia(ctxA.db, A.id, contentId);
    const old = media[1]!;
    expect(old.analysis).not.toBeNull();
    const slideBefore = (await listGenerated(ctxA.db, A.id, contentId)).slides.find((s) => s.mediaId === old.id)!;
    expect(stored(old.id)).toHaveLength(2);
    const { id, state } = await replaceWith(ctxA, { kind: 'media', mediaId: old.id }, 7);
    const now = await listMedia(ctxA.db, A.id, contentId);
    expect(now.map((m) => m.id)).toEqual([media[0]!.id, id, media[2]!.id]);
    const fresh = now[1]!;
    expect(fresh).toMatchObject({ position: old.position, analysis: null, kind: 'image', previewPath: expect.any(String) });
    expect(parseMediaPath(fresh.storagePath)).toMatchObject({ userId: A.id, projectId, contentId, mediaId: id, preview: false });
    expect(stored(old.id)).toHaveLength(0);
    expect(stored(id)).toHaveLength(2);
    const slide = (await listGenerated(ctxA.db, A.id, contentId)).slides.find((s) => s.id === slideBefore.id)!;
    expect(slide).toMatchObject({ mediaId: id, heading: slideBefore.heading, body: slideBefore.body, role: slideBefore.role, style: slideBefore.style });
    expect(state.slides.find((s) => s.id === slide.id)?.mediaId).toBe(id);
    expect((await loadGenerated(ctxA, contentId)).mediaChanged).toBe(false);
  });

  it('the next AI step analyses the new photo again (nothing runs by itself)', async () => {
    const { count } = await worker.from('ai_jobs').select('id', { count: 'exact', head: true }).eq('status', 'queued');
    expect(count).toBe(0);
    const step = await runAngles(ctxA, contentId, { force: true }, 'ro');
    expect(step.stage).toBe('analysis');
    await workerCompletes('image_analysis', (input) => ({
      images: (input.media as Ref[]).map((m) => ({ mediaId: m.mediaId, summary: 'Apa.', subjects: ['bazin'], brightness: 'mid', tone: 'cool', calmArea: 'top', cautions: [] })),
      suggestedOrder: (input.media as Ref[]).map((m) => m.mediaId),
    }));
    await runAngles(ctxA, contentId, {}, 'ro');
    expect((await listMedia(ctxA.db, A.id, contentId)).every((m) => m.analysis)).toBe(true);
    await worker.from('ai_jobs').delete().eq('status', 'queued'); // the angles job it queued is not needed here
  });

  it('one slide\'s photo, shown only by that slide: replaced in place; a retry of the confirmation changes nothing', async () => {
    const g = await listGenerated(ctxA.db, A.id, contentId);
    const slide = g.slides[2]!;
    const count = (await listMedia(ctxA.db, A.id, contentId)).length;
    const target = { kind: 'slide' as const, slideId: slide.id };
    const { id, ticket } = await replaceWith(ctxA, target, 8);
    const now = await listMedia(ctxA.db, A.id, contentId);
    expect(now).toHaveLength(count);
    expect(now.some((m) => m.id === slide.mediaId)).toBe(false);
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[2]).toMatchObject({ id: slide.id, mediaId: id, heading: slide.heading });
    await confirmReplace(ctxA, contentId, { target, upload: { ...spec(8), mediaId: ticket.mediaId } });
    expect(await listMedia(ctxA.db, A.id, contentId)).toHaveLength(count);
  });

  it('a slide without a photo gets a new photo added for it', async () => {
    const victim = (await listMedia(ctxA.db, A.id, contentId))[2]!;
    await removeMedia(ctxA, contentId, victim.id);
    const slide = (await listGenerated(ctxA.db, A.id, contentId)).slides[2]!;
    expect(slide.mediaId).toBeNull();
    const { id } = await replaceWith(ctxA, { kind: 'slide', slideId: slide.id }, 9);
    const now = await listMedia(ctxA.db, A.id, contentId);
    expect(now.map((m) => m.id)).toContain(id);
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[2]!.mediaId).toBe(id);
  });

  it('checks the stored file like any upload: missing or of another type is refused, the wrong file removed', async () => {
    const old = (await listMedia(ctxA.db, A.id, contentId))[0]!;
    const target = { kind: 'media' as const, mediaId: old.id };
    const a = await prepareReplace(ctxA, contentId, { target, file: spec(3) });
    await expect(confirmReplace(ctxA, contentId, { target, upload: { ...spec(3), mediaId: a.ticket.mediaId } })).rejects.toMatchObject({ code: 'not_found' });
    const b = await prepareReplace(ctxA, contentId, { target, file: spec(4, { type: 'image/png', preview: false }) });
    await put(b.ticket.original, jpeg(4), 'image/jpeg');
    await expect(confirmReplace(ctxA, contentId, { target, upload: { ...spec(4, { type: 'image/png', preview: false }), mediaId: b.ticket.mediaId } })).rejects.toMatchObject({ code: 'conflict' });
    expect(stored(b.ticket.mediaId)).toHaveLength(0);
    expect((await listMedia(ctxA.db, A.id, contentId))[0]!.id).toBe(old.id); // untouched
    /* Videos cannot be a replacement. */
    await expect(prepareReplace(ctxA, contentId, { target, file: { ...spec(5), type: 'video/mp4' } })).rejects.toThrow();
  });

  it('refuses someone else\'s post, another post\'s photo and made-up targets', async () => {
    const mine = (await listMedia(ctxA.db, A.id, contentId))[0]!;
    await expect(prepareReplace(ctxB, contentId, { target: { kind: 'media', mediaId: mine.id }, file: spec(1) })).rejects.toMatchObject({ code: 'not_found' });
    await expect(prepareReplace(ctxA, contentId, { target: { kind: 'media', mediaId: otherPostMedia }, file: spec(1) })).rejects.toMatchObject({ code: 'not_found' });
    await expect(prepareReplace(ctxA, contentId, { target: { kind: 'media', mediaId: bMedia }, file: spec(1) })).rejects.toMatchObject({ code: 'not_found' });
    await expect(prepareReplace(ctxA, contentId, { target: { kind: 'slide', slideId: '99999999-9999-4999-8999-999999999999' }, file: spec(1) })).rejects.toMatchObject({ code: 'not_found' });
    await expect(prepareReplace(ctxA, contentId, { target: { kind: 'path', path: `${B.id}/x` }, file: spec(1) })).rejects.toThrow();
    /* B cannot confirm into A's post with a ticket of A's. */
    const { ticket } = await prepareReplace(ctxA, contentId, { target: { kind: 'media', mediaId: mine.id }, file: spec(2) });
    await put(ticket.original, jpeg(2)); await put(ticket.preview!, jpeg(102));
    await expect(confirmReplace(ctxB, contentId, { target: { kind: 'media', mediaId: mine.id }, upload: { ...spec(2), mediaId: ticket.mediaId } })).rejects.toMatchObject({ code: 'not_found' });
    expect((await listMedia(ctxA.db, A.id, contentId))[0]!.id).toBe(mine.id);
    expect(fake.storedFiles().some((n) => n.includes(otherPostMedia))).toBe(true); // other posts' files untouched
  });

  it('at the 10-photo limit: a replacement still works, an added photo does not, a failed insert puts the old photo back', async () => {
    const have = (await listMedia(ctxA.db, A.id, contentId)).length;
    await upload(ctxA, contentId, 10 - have);
    expect(await listMedia(ctxA.db, A.id, contentId)).toHaveLength(10);
    const old = (await listMedia(ctxA.db, A.id, contentId))[0]!;
    const slides = (await listGenerated(ctxA.db, A.id, contentId)).slides;
    const showing = slides.filter((s) => s.mediaId === old.id).map((s) => s.id);
    expect(showing.length).toBeGreaterThan(0);

    const { id } = await replaceWith(ctxA, { kind: 'media', mediaId: old.id }, 11);
    const now = await listMedia(ctxA.db, A.id, contentId);
    expect(now).toHaveLength(10);
    expect(now[0]!.id).toBe(id);
    expect(stored(old.id)).toHaveLength(0);
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides.filter((s) => s.mediaId === id).map((s) => s.id)).toEqual(showing);

    /* A slide without a photo would need an 11th one. */
    const victim = now[9]!;
    await removeMedia(ctxA, contentId, victim.id);
    await upload(ctxA, contentId, 1);
    const s0 = (await listGenerated(ctxA.db, A.id, contentId)).slides[0]!;
    await ctxA.db.from('slides').update({ media_asset_id: null }).eq('id', s0.id);
    await expect(prepareReplace(ctxA, contentId, { target: { kind: 'slide', slideId: s0.id }, file: spec(1) })).rejects.toMatchObject({ code: 'limit' });
    await ctxA.db.from('slides').update({ media_asset_id: id }).eq('id', s0.id);

    /* The insert fails after the old row was removed: the old row (and its analysis and slides) come back. */
    await setSlidePhoto(ctxA, contentId, { slideId: s0.id, mediaId: id });
    const keep = (await listMedia(ctxA.db, A.id, contentId)).find((m) => m.id === id)!;
    const { ticket } = await prepareReplace(ctxA, contentId, { target: { kind: 'media', mediaId: id }, file: spec(12) });
    await put(ticket.original, jpeg(12)); await put(ticket.preview!, jpeg(112));
    failing.next = true;
    await expect(confirmReplace(ctxA, contentId, { target: { kind: 'media', mediaId: id }, upload: { ...spec(12), mediaId: ticket.mediaId } })).rejects.toThrow('insert failed');
    const back = await listMedia(ctxA.db, A.id, contentId);
    expect(back).toHaveLength(10);
    expect(back.find((m) => m.id === id)).toMatchObject({ storagePath: keep.storagePath, previewPath: keep.previewPath, position: keep.position });
    expect(stored(id)).toHaveLength(2);
    expect(stored(ticket.mediaId)).toHaveLength(0);
    expect((await listGenerated(ctxA.db, A.id, contentId)).slides[0]!.mediaId).toBe(id);
  });
});
