'use client';
/* New content, step 2 (prototype Views.story): the story behind the photos, in the creator's words, with optional
   detail and a working title. Everything autosaves; dictation is offered on every field where the browser supports
   it. The side panel says what the AI will use. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { patchContentAction, submitStoryAction } from '@/app/actions/content';
import { translator, type MessageKey } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { STORY_LIMITS, type ResumeInfo, type Story, type StoryField } from '@/lib/content';
import { useToast } from '../useToast';
import { FlowSteps } from './FlowSteps';
import { MicButton, appendText } from './MicButton';
import { saveLabelKey, useAutosave } from './useAutosave';

export type StoryContext = {
  strategy: { version: number; approvedAt: string } | null; voice: string; audience: string; look: string; photos: number; analysed: number; language: string;
  recent: string[];
};

const OPTIONAL: StoryField[] = ['happened', 'emotion', 'message', 'reaction', 'particular', 'instructions'];
const PLACEHOLDER: Partial<Record<StoryField, MessageKey>> = {
  story: 'story.ph.story', happened: 'story.ph.happened', emotion: 'story.ph.emotion', message: 'story.ph.message', reaction: 'story.ph.reaction', instructions: 'story.ph.instructions',
};

type Patch = { title?: string; story?: Partial<Story> };

export function StoryStep({ locale, post, initial, title: initialTitle, context, sample }: {
  locale: Locale; post: ResumeInfo; initial: Story; title: string; context: StoryContext; sample: { title: string; story: Story };
}) {
  const L = translator(locale);
  const router = useRouter();
  const [toast, show] = useToast();
  const [story, setStory] = useState<Story>(initial);
  const [title, setTitle] = useState(initialTitle);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const saver = useAutosave<Patch>(async (_k, v) => (await patchContentAction(post.id, v)).ok);
  /* The latest story, so dictation results that arrive later append to the current text. */
  const latest = useRef(initial);

  const setField = (k: StoryField, v: string) => {
    const next = { ...latest.current, [k]: v.slice(0, STORY_LIMITS[k]) };
    latest.current = next;
    setStory(next);
    if (k === 'story' && v.trim()) setError(false);
    saver.put('story', { story: next });
  };
  const saveTitle = (v: string) => { setTitle(v); saver.put('title', { title: v }); };

  const useSample = () => {
    latest.current = sample.story;
    setStory(sample.story); setTitle(sample.title); setError(false);
    saver.put('story', { story: sample.story }); saver.put('title', { title: sample.title });
  };

  const next = async () => {
    if (!story.story.trim()) { setError(true); document.getElementById('f-story')?.focus(); return; }
    setBusy(true);
    const saved = await saver.flush();
    const r = saved ? await submitStoryAction(post.id).catch(() => null) : null;
    if (!r?.ok) { setBusy(false); show(L('common.notSaved'), true); return; }
    router.push(`/studio/${post.id}/angles`);
  };

  const fieldLabel = (k: StoryField) => L(`story.f.${k}` as MessageKey);
  const area = (k: StoryField, rows: number) => (
    <div className="field">
      <label htmlFor={`f-${k}`}>{fieldLabel(k)}{k !== 'story' ? <span className="muted small"> · {L('common.optional')}</span> : null}</label>
      <div className="mic-wrap is-area">
        <textarea id={`f-${k}`} rows={rows} value={story[k]} maxLength={STORY_LIMITS[k]} placeholder={PLACEHOLDER[k] ? L(PLACEHOLDER[k]!) : undefined}
          onChange={(e) => setField(k, e.currentTarget.value)} aria-invalid={k === 'story' && error ? true : undefined}
          aria-describedby={k === 'story' && error ? 'story-err' : undefined} />
        <MicButton L={L} locale={locale} field={fieldLabel(k)} onText={(t) => setField(k, appendText(latest.current[k], t))} onMessage={show} />
      </div>
      {k === 'story' && error ? <p id="story-err" className="field-error" role="alert">{L('story.err')}</p> : null}
    </div>
  );
  const saveKey = saveLabelKey(saver.status);

  return (
    <div className="page">
      <FlowSteps L={L} post={{ ...post, hasStory: post.hasStory || !!story.story.trim() }} current="story" />
      <div className="split">
        <div>
          <header className="page-head"><div><h1>{L('story.h1')}</h1><p className="muted">{L('story.lede')}</p></div></header>
          {area('story', 7)}
          <button type="button" className="btn small ghost" onClick={useSample}>{L('story.sample')}</button>
          <details className="more mt">
            <summary>{L('story.more')}</summary>
            {OPTIONAL.map((k) => <div key={k}>{area(k, k === 'particular' || k === 'instructions' || k === 'happened' ? 3 : 2)}</div>)}
          </details>
          <div className="field mt">
            <label htmlFor="f-title">{L('story.f.title')}<span className="muted small"> · {L('common.optional')}</span></label>
            <input id="f-title" value={title} maxLength={160} placeholder={L('story.ph.title')} onChange={(e) => saveTitle(e.currentTarget.value)} />
          </div>
          <p className={`muted small${saver.status === 'error' ? ' field-error' : ''}`} role="status" aria-live="polite">{saveKey ? L(saveKey) : L('common.savedAuto')}</p>
          <div className="row between gap form-actions">
            <Link className="btn ghost" href={`/studio/${post.id}/media`} onClick={() => void saver.flush()}>{L('story.backMedia')}</Link>
            <button type="button" className="btn primary" onClick={() => void next()} disabled={busy} aria-busy={busy || undefined}>{L('story.seeAngles')}</button>
          </div>
        </div>
        <aside className="card ctx" aria-labelledby="ctxH">
          <h2 id="ctxH" className="h4">{L('ctx.title')}</h2>
          <dl>
            <dt>{L('ctx.strategy')}</dt>
            <dd>{context.strategy ? L('ctx.approved', { v: context.strategy.version, date: context.strategy.approvedAt }) : <Link href="/strategy">{L('ctx.notApproved')}</Link>}</dd>
            <dt>{L('ctx.voice')}</dt><dd>{context.voice || L('ctx.notDescribed')}</dd>
            <dt>{L('ctx.audience')}</dt><dd>{context.audience || L('ctx.notDescribed')}</dd>
            <dt>{L('ctx.look')}</dt><dd>{context.look}</dd>
            <dt>{L('ctx.photos')}</dt><dd>{L('ctx.photoCount', { n: context.photos })}</dd>
            <dt>{L('ctx.avoid')}</dt><dd>{context.recent.length ? context.recent.join(' · ') : L('ctx.noEarlier')}</dd>
            <dt>{L('ctx.language')}</dt><dd>{context.language}</dd>
          </dl>
        </aside>
      </div>
      {toast}
    </div>
  );
}
