/* Content Studio end to end on real Postgres (PGlite with the migrations and RLS), through supabase-js and the fake
   PostgREST + Storage in tests/support: create a post, upload through signed URLs (paths chosen by the server, files
   checked after upload), the 10-file cap, owner isolation in the database and in Storage, the story, the
   analysis -> angles pipeline, generate, applying the result exactly once (and never an older job over a newer one),
   edits, removing media and deleting a post with its files. The worker is played by the service role. */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { originalPath, parseMediaPath, previewPath } from '@/lib/content';
import type { AuthedContext } from '@/server/auth/session';
import { RepoError } from '@/server/repositories/errors';
import { applyGenerateJob, getContent, listGenerated, listMedia } from '@/server/repositories/content';
import { createProject } from '@/server/repositories/projects';
import {
  confirmUpload, createOrResumeDraft, deleteContent, loadStudio, patchContent, prepareUploads, removeMedia, reorderMedia, submitStory,
} from '@/server/services/content';
import { editGenerated, loadAngles, loadGenerated, regenerate, runAngles, startGenerate } from '@/server/services/contentAi';
import type { Database } from '@/types/db';
import { createFakeSupabase, fakeToken } from '../../support/fakeSupabase';
import { workerInputs } from '../../support/workerInput';

const A = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };
const B = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' };
const SERVICE = 'sb_secret_test_only_000000000000';
const PUBLISHABLE = 'sb_publishable_test_only_0000';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, 72, 0, 72, 0, 0, 0xff, 0xd9]);
const MP4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0, 0, 0, 0]);

let server: Server;
let fake: Awaited<ReturnType<typeof createFakeSupabase>>;
let url: string;
let ctxA: AuthedContext, ctxB: AuthedContext, worker: SupabaseClient;
let projectId: string;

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
});
afterAll(async () => { server?.close(); await fake?.close(); });

/** What the browser does with a ticket: PUT the bytes to the signed URL. */
async function put(signed: string, bytes: Buffer, type: string) {
  const r = await fetch(signed, { method: 'PUT', body: new Uint8Array(bytes), headers: { 'content-type': type, 'x-upsert': 'false', apikey: PUBLISHABLE } });
  return r.status;
}

/** Plays the worker: claims the next job, checks its kind, completes it with data built from its input. */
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
async function workerFails(code: string) {
  const { data: claimed } = await worker.rpc('claim_ai_job', { p_worker: 'test-mac', p_stale_after_seconds: 900 });
  const job = (claimed as { id: string }[])[0]!;
  await worker.rpc('fail_ai_job', { p_id: job.id, p_worker: 'test-mac', p_error: code, p_retry_after_seconds: null });
}

type Ref = { mediaId: string; mimeType: string };
const analysis = (input: Record<string, unknown>) => {
  const media = input.media as Ref[];
  return {
    images: media.map((m, i) => ({ mediaId: m.mediaId, summary: `Fotografia ${i + 1}: apa linistita.`, subjects: ['bazin'], brightness: 'mid', tone: 'cool', calmArea: 'top', cautions: [] })),
    suggestedOrder: [...media].reverse().map((m) => m.mediaId),
  };
};
const angles = () => ({
  angles: [
    { id: 'story', name: 'Poveste', approach: 'storytelling', objective: 'trust', line: '6:00. Fara chef.', why: 'Concret.', weak: false, better: '', betterId: '', repeat: '' },
    { id: 'humour', name: 'Umor', approach: 'humour', objective: 'attention', line: 'Alarma: 5:45.', why: 'Lejer.', weak: false, better: '', betterId: '', repeat: '' },
    { id: 'community', name: 'Comunitate', approach: 'community', objective: 'engagement', line: 'Pentru fiecare mama.', why: 'Grup.', weak: false, better: '', betterId: '', repeat: '' },
    { id: 'quote', name: 'Citat', approach: 'motivation', objective: 'attention', line: 'Disciplina ramane.', why: 'Generic.', weak: true, better: 'Povestea e mai puternica.', betterId: 'story', repeat: '' },
  ],
});
const generated = (tag: string) => (input: Record<string, unknown>) => {
  const media = input.media as Ref[];
  return {
    hooks: [1, 2, 3, 4, 5].map((i) => ({ text: `${tag} deschidere ${i}`, type: 'curiosity', why: 'De ce.' })),
    slides: media.map((m, i) => ({ mediaId: m.mediaId, role: i === 0 ? 'hook' : i === media.length - 1 ? 'cta' : 'context', heading: `${tag} slide ${i + 1}`, body: '' })),
    captions: [{ kind: 'short', text: `${tag} scurt` }, { kind: 'story', text: `${tag} poveste` }, { kind: 'community', text: `${tag} comunitate` }],
    ctas: [{ type: 'question', text: 'Tu?' }, { type: 'save', text: 'Salveaza.' }, { type: 'share', text: 'Povesteste.' }],
    hashtags: ['#inot', '#mamicasportiva'],
    keywords: ['inot dimineata', 'motivatie'],
  };
};

describe('content flow', () => {
  let contentId: string;
  const images: string[] = [];
  let videoId: string;

  it('"Create new content" creates a draft, and resumes an untouched one instead of piling up empties', async () => {
    const c = await createOrResumeDraft(ctxA, projectId, { format: 'ig-carousel' }, 'ro');
    contentId = c.id;
    expect(c.status).toBe('draft');
    const again = await createOrResumeDraft(ctxA, projectId, { format: 'ig-post' }, 'ro');
    expect(again.id).toBe(c.id);
    expect(again.format).toBe('ig-post');
    await patchContent(ctxA, c.id, { format: 'ig-carousel' });
    await expect(createOrResumeDraft(ctxA, projectId, { format: 'gif' }, 'ro')).rejects.toThrow();
    await expect(createOrResumeDraft(ctxB, projectId, {}, 'ro')).rejects.toBeInstanceOf(RepoError);
  });

  it('uploads through signed URLs to paths the server chose, then records what arrived', async () => {
    const files = [1, 2, 3].map((i) => ({ name: `0${i}-bazin.jpg`, type: 'image/jpeg', size: JPEG.length, width: 1080, height: 1350, preview: true }));
    const { tickets, apiKey } = await prepareUploads(ctxA, contentId, { files: [...files, { name: 'clip.mp4', type: 'video/mp4', size: MP4.length, width: null, height: null, preview: false }] });
    expect(apiKey).toBe(PUBLISHABLE);
    expect(tickets).toHaveLength(4);
    for (const [i, t] of tickets.entries()) {
      const path = decodeURIComponent(new URL(t.original).pathname.replace(/^\/storage\/v1\/object\/upload\/sign\/media\//, ''));
      const parts = parseMediaPath(path)!;
      expect(parts).toMatchObject({ userId: A.id, projectId, contentId, mediaId: t.mediaId, preview: false });
      if (i < 3) {
        expect(await put(t.original, JPEG, 'image/jpeg')).toBe(200);
        expect(await put(t.preview!, JPEG, 'image/jpeg')).toBe(200);
        const m = await confirmUpload(ctxA, contentId, { ...files[i], mediaId: t.mediaId });
        expect(m).toMatchObject({ kind: 'image', position: i, byteSize: JPEG.length, width: 1080, height: 1350 });
        expect(m.previewPath).toBe(previewPath({ userId: A.id, projectId, contentId, mediaId: t.mediaId }));
        images.push(m.id);
      } else {
        expect(t.preview).toBeNull();
        expect(await put(t.original, MP4, 'video/mp4')).toBe(200);
        const v = await confirmUpload(ctxA, contentId, { name: 'clip.mp4', type: 'video/mp4', size: MP4.length, width: null, height: null, preview: false, mediaId: t.mediaId });
        expect(v.kind).toBe('video');
        videoId = v.id;
      }
    }
    /* Confirming twice (a retry) returns the same row. */
    const again = await confirmUpload(ctxA, contentId, { ...files[0], mediaId: tickets[0]!.mediaId });
    expect(again.id).toBe(images[0]);
    expect((await listMedia(ctxA.db, A.id, contentId)).map((m) => m.id)).toEqual([...images, videoId]);
  });

  it('refuses a confirm without an upload, with a different stored type, or for someone else', async () => {
    const f = { name: 'x.jpg', type: 'image/jpeg', size: JPEG.length, width: null, height: null, preview: false };
    const { tickets } = await prepareUploads(ctxA, contentId, { files: [f, f] });
    await expect(confirmUpload(ctxA, contentId, { ...f, mediaId: tickets[0]!.mediaId })).rejects.toMatchObject({ code: 'not_found' });
    /* Uploaded as PNG but declared JPEG: the signed path is .jpg, the stored type says png. */
    expect(await put(tickets[1]!.original, JPEG, 'image/png')).toBe(200);
    await expect(confirmUpload(ctxA, contentId, { ...f, mediaId: tickets[1]!.mediaId })).rejects.toMatchObject({ code: 'conflict' });
    /* The mismatched file was removed again. */
    expect(fake.storedFiles().some((n) => n.includes(tickets[1]!.mediaId))).toBe(false);
    await expect(confirmUpload(ctxB, contentId, { ...f, mediaId: tickets[0]!.mediaId })).rejects.toMatchObject({ code: 'not_found' });
    await expect(prepareUploads(ctxB, contentId, { files: [f] })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('the bucket only lets a user upload into, read and sign their own folder', async () => {
    const foreign = originalPath({ userId: A.id, projectId, contentId, mediaId: '99999999-9999-4999-8999-999999999999' }, 'image/jpeg');
    const sign = await ctxB.db.storage.from('media').createSignedUploadUrl(foreign);
    expect(sign.error).not.toBeNull();
    const own = await ctxA.db.storage.from('media').list(`${A.id}/${projectId}/${contentId}`);
    expect(own.data?.length).toBeGreaterThanOrEqual(7);
    const peek = await ctxB.db.storage.from('media').list(`${A.id}/${projectId}/${contentId}`);
    expect(peek.data ?? []).toEqual([]);
    const m = (await listMedia(ctxA.db, A.id, contentId))[0]!;
    const signedB = await ctxB.db.storage.from('media').createSignedUrls([m.storagePath], 60);
    expect(signedB.data?.[0]?.signedUrl ?? null).toBeNull();
    const signedA = await ctxA.db.storage.from('media').createSignedUrls([m.storagePath], 60);
    const bytes = Buffer.from(await (await fetch(signedA.data![0]!.signedUrl!)).arrayBuffer());
    expect(bytes.equals(JPEG)).toBe(true);
    /* A tampered token is refused. */
    expect((await fetch(signedA.data![0]!.signedUrl!.replace(/token=.{4}/, 'token=AAAA'))).status).toBe(400);
  });

  it('caps a post at 10 media files', async () => {
    const f = { name: 'x.jpg', type: 'image/jpeg', size: JPEG.length, width: null, height: null, preview: false };
    await expect(prepareUploads(ctxA, contentId, { files: Array.from({ length: 7 }, () => f) })).rejects.toMatchObject({ code: 'limit' });
    await expect(prepareUploads(ctxA, contentId, { files: Array.from({ length: 11 }, () => f) })).rejects.toThrow();
  });

  it('saves the story; "See angles" needs one and gives an untitled post a working title', async () => {
    await expect(submitStory(ctxA, contentId)).rejects.toMatchObject({ code: 'conflict' });
    await expect(runAngles(ctxA, contentId, {}, 'ro')).rejects.toMatchObject({ code: 'conflict' });
    await patchContent(ctxA, contentId, { story: { story: 'Pozele sunt de azi-dimineata, de la 6, de la bazin. N-aveam chef.', message: 'Motivatia nu vine prima.' } });
    const c = await submitStory(ctxA, contentId);
    expect(c.title).toBe('de azi-dimineata, de la 6, de la bazin');
    expect(c.story.message).toBe('Motivatia nu vine prima.');
    await expect(patchContent(ctxA, contentId, { story: { nope: 'x' } })).rejects.toThrow();
  });

  it('analyses the photos first (previews only, videos left out), then asks for angles grounded in them', async () => {
    const s1 = await runAngles(ctxA, contentId, {}, 'ro');
    expect(s1.stage).toBe('analysis');
    /* A double tap reuses the waiting job. */
    const s1b = await runAngles(ctxA, contentId, {}, 'ro');
    expect(s1b.stage === 'analysis' && s1b.job.id).toBe(s1.stage === 'analysis' && s1.job.id);
    const job = await workerCompletes('image_analysis', (input, files) => {
      const media = input.media as Ref[];
      expect(media.map((m) => m.mediaId)).toEqual(images);
      expect(media.every((m) => m.mimeType === 'image/jpeg')).toBe(true);
      expect(files.map((f) => f.path)).toEqual(images.map((id) => `${A.id}/${projectId}/${contentId}/${id}.preview.jpg`));
      return analysis(input);
    });
    const s2 = await runAngles(ctxA, contentId, {}, 'ro');
    expect(s2.stage).toBe('angles');
    const media = await listMedia(ctxA.db, A.id, contentId);
    expect(media.filter((m) => m.kind === 'image').every((m) => m.analysis?.summary.startsWith('Fotografia'))).toBe(true);
    expect((await getContent(ctxA.db, A.id, contentId)).analysisJobId).toBe(job.id);
    await workerCompletes('angles', (input) => {
      expect(input.imageSummaries).toHaveLength(3);
      expect((input.story as { story: string }).story).toContain('bazin');
      return angles();
    });
    expect((await runAngles(ctxA, contentId, {}, 'ro')).stage).toBe('ready');
    const st = await loadAngles(ctxA, contentId);
    expect(st.content.angles.map((a) => a.id)).toEqual(['story', 'humour', 'community', 'quote']);
    expect(st.job).toBeNull();
    expect(st.suggestedOrder).toEqual([...images].reverse());
    expect(st.media.every((m) => !('storagePath' in m))).toBe(true);
    expect(st.media.filter((m) => m.kind === 'image').every((m) => m.previewUrl?.startsWith(url))).toBe(true);
  });

  it('a changed story makes the angles stale; a failed job is shown until retried', async () => {
    await patchContent(ctxA, contentId, { story: { story: 'Pozele sunt de azi, de la 6, de la bazin. N-aveam chef deloc.' } });
    expect((await getContent(ctxA.db, A.id, contentId)).angles).toEqual([]);
    const s = await runAngles(ctxA, contentId, {}, 'ro');
    expect(s.stage).toBe('angles'); // the photos are analysed already
    await workerFails('timeout');
    const shown = await runAngles(ctxA, contentId, {}, 'ro');
    expect(shown.stage === 'angles' && shown.job.status).toBe('error');
    expect((await loadAngles(ctxA, contentId)).job?.stage).toBe('angles');
    const retry = await runAngles(ctxA, contentId, { force: true }, 'ro');
    expect(retry.stage === 'angles' && retry.job.status).toBe('queued');
    await workerCompletes('angles', angles);
    expect((await runAngles(ctxA, contentId, {}, 'ro')).stage).toBe('ready');
  });

  it('generates for a chosen (not weak) angle with the photos in order, and applies the result once', async () => {
    await expect(startGenerate(ctxA, contentId, { angleId: 'quote' }, 'ro')).rejects.toMatchObject({ code: 'not_found' });
    await expect(startGenerate(ctxA, contentId, { angleId: 'story', lookId: '99999999-9999-4999-8999-999999999999' }, 'ro')).rejects.toMatchObject({ code: 'not_found' });
    const job = await startGenerate(ctxA, contentId, { angleId: 'story' }, 'ro');
    expect((await startGenerate(ctxA, contentId, { angleId: 'story' }, 'ro')).id).toBe(job.id);
    expect((await loadGenerated(ctxA, contentId)).job?.id).toBe(job.id);
    await workerCompletes('generate', (input) => {
      expect((input.media as Ref[]).map((m) => m.mediaId)).toEqual(images);
      expect(input.videos).toBe(1);
      expect((input.angle as { name: string }).name).toBe('Poveste');
      expect((input.imageSummaries as { calmArea: string }[])[0]!.calmArea).toBe('top');
      return generated('v1')(input);
    });
    const st = await loadGenerated(ctxA, contentId);
    expect(st.job).toBeNull();
    expect(st.content.status).toBe('ready');
    expect(st.content.generateJobId).toBe(job.id);
    expect(st.content.hashtags).toBe('#inot #mamicasportiva');
    expect(st.content.keywords).toBe('inot dimineata, motivatie');
    expect(st.generated.hooks).toHaveLength(5);
    expect(st.generated.hooks[0]).toMatchObject({ selected: true, lang: 'ro' });
    expect(st.generated.slides.map((s) => s.mediaId)).toEqual(images);
    expect(st.generated.slides[0]!.heading).toBe('v1 deschidere 1'); // slide 1 shows the selected hook
    expect(st.generated.captions.find((c) => c.selected)?.kind).toBe('story');
    expect(st.generated.ctas[0]!.selected).toBe(true);
    expect(st.mediaChanged).toBe(false);
    /* Loading again (or a second tab) does not duplicate anything. */
    await loadGenerated(ctxA, contentId);
    expect((await listGenerated(ctxA.db, A.id, contentId)).hooks).toHaveLength(5);
    expect((await loadStudio(ctxA, projectId))[0]).toMatchObject({ id: contentId, generated: true, status: 'ready', mediaCount: 4, thumb: { heading: 'v1 deschidere 1' } });
  });

  it('edits: hooks (the selected one is slide 1), slides, captions, CTA selection and on the last slide, tags', async () => {
    const g = await listGenerated(ctxA.db, A.id, contentId);
    await editGenerated(ctxA, contentId, { kind: 'hookSelect', id: g.hooks[2]!.id });
    await editGenerated(ctxA, contentId, { kind: 'hook', id: g.hooks[2]!.id, text: 'Ora 6.\nZero chef.' });
    await editGenerated(ctxA, contentId, { kind: 'slide', id: g.slides[1]!.id, heading: 'Context *nou*', body: 'Text mic' });
    await editGenerated(ctxA, contentId, { kind: 'caption', id: g.captions[0]!.id, text: 'Scurt, editat.' });
    await editGenerated(ctxA, contentId, { kind: 'captionSelect', id: g.captions[0]!.id });
    await editGenerated(ctxA, contentId, { kind: 'ctaSelect', id: g.ctas[1]!.id });
    await editGenerated(ctxA, contentId, { kind: 'ctaToLast' });
    await editGenerated(ctxA, contentId, { kind: 'tags', keywords: 'inot, dimineata', hashtags: '#inot #romania' });
    const after = await listGenerated(ctxA.db, A.id, contentId);
    expect(after.hooks.filter((h) => h.selected).map((h) => h.text)).toEqual(['Ora 6. Zero chef.']);
    expect(after.slides[0]!.heading).toBe('Ora 6. Zero chef.');
    expect(after.slides[1]).toMatchObject({ heading: 'Context *nou*', body: 'Text mic' });
    expect(after.slides[after.slides.length - 1]!.heading).toBe('Salveaza.');
    expect(after.captions.filter((c) => c.selected).map((c) => c.text)).toEqual(['Scurt, editat.']);
    expect(after.ctas.filter((c) => c.selected).map((c) => c.type)).toEqual(['save']);
    expect((await getContent(ctxA.db, A.id, contentId)).hashtags).toBe('#inot #romania');
    await expect(editGenerated(ctxA, contentId, { kind: 'hook', id: g.hooks[0]!.id, text: '   ' })).rejects.toThrow();
    await expect(editGenerated(ctxB, contentId, { kind: 'hookSelect', id: g.hooks[0]!.id })).rejects.toMatchObject({ code: 'not_found' });
    /* An id of another post's row is not found in this post. */
    await expect(editGenerated(ctxA, contentId, { kind: 'slide', id: '99999999-9999-4999-8999-999999999999', heading: 'x', body: '' })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('regenerating replaces everything; an older job is never applied over a newer one; others cannot apply', async () => {
    const first = (await getContent(ctxA.db, A.id, contentId)).generateJobId!;
    const job = await regenerate(ctxA, contentId, 'en');
    await workerCompletes('generate', generated('v2'));
    const st = await loadGenerated(ctxA, contentId);
    expect(st.content.generateJobId).toBe(job.id);
    expect(st.content.lang).toBe('en');
    expect(st.generated.hooks.map((h) => h.text)[0]).toBe('v2 deschidere 1');
    expect(st.generated.hooks.every((h) => h.lang === 'en')).toBe(true);
    const back = await applyGenerateJob(ctxA.db, A.id, contentId, first);
    expect(back.generateJobId).toBe(job.id);
    expect((await listGenerated(ctxA.db, A.id, contentId)).hooks[0]!.text).toBe('v2 deschidere 1');
    const viaB = await ctxB.db.rpc('apply_generate_job', { p_content_id: contentId, p_job_id: job.id });
    expect(viaB.error?.code).toBe('P0002');
  });

  it('a result whose slide points at a photo outside the post is refused, and the screen says so', async () => {
    const other = await createOrResumeDraft(ctxA, projectId, {}, 'ro');
    expect(other.id).not.toBe(contentId);
    await regenerate(ctxA, contentId, 'ro');
    await workerCompletes('generate', (input) => {
      const r = generated('bad')(input);
      r.slides[0]!.mediaId = '99999999-9999-4999-8999-999999999999';
      return r;
    });
    const st = await loadGenerated(ctxA, contentId);
    expect(st.applyFailed).toBe(true);
    expect(st.job).toBeNull();
    expect(st.generated.hooks[0]!.text).toBe('v2 deschidere 1');
  });

  it('reordering and removing photos marks the slides as out of date', async () => {
    await expect(reorderMedia(ctxA, contentId, { ids: images })).rejects.toMatchObject({ code: 'conflict' }); // the video is missing
    const order = [images[1]!, images[0]!, images[2]!, videoId];
    expect((await reorderMedia(ctxA, contentId, { ids: order })).map((m) => m.id)).toEqual(order);
    expect((await loadGenerated(ctxA, contentId)).mediaChanged).toBe(true);
    await reorderMedia(ctxA, contentId, { ids: [...images, videoId] });
    const victim = (await listMedia(ctxA.db, A.id, contentId))[2]!;
    await removeMedia(ctxA, contentId, victim.id);
    expect(fake.storedFiles().some((n) => n.includes(victim.id))).toBe(false);
    expect((await loadGenerated(ctxA, contentId)).mediaChanged).toBe(true);
    await expect(removeMedia(ctxB, contentId, images[0]!)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('deleting a post removes its rows and every file in its folder', async () => {
    await expect(deleteContent(ctxB, contentId)).rejects.toMatchObject({ code: 'not_found' });
    const folder = `media/${A.id}/${projectId}/${contentId}/`;
    expect(fake.storedFiles().some((n) => n.startsWith(folder))).toBe(true);
    await deleteContent(ctxA, contentId);
    expect(fake.storedFiles().some((n) => n.startsWith(folder))).toBe(false);
    await expect(getContent(ctxA.db, A.id, contentId)).rejects.toMatchObject({ code: 'not_found' });
    expect((await ctxA.db.from('hooks').select('id').eq('content_project_id', contentId)).data).toEqual([]);
  });
});
