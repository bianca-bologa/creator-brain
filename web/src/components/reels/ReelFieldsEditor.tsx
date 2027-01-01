'use client';
/* The reel brief: topic (required), what happens in the video, audience, tone chips plus free text, and the goal.
   Used by the new-reel form and by "Reel details" on a reel. Plain text fields with dictation where the browser has
   it. The parent owns the value. */
import { useEffect, useRef } from 'react';
import type { MessageKey, Translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { REEL_GOALS, REEL_LIMITS, REEL_TONES, type ReelFields } from '@/lib/reels';
import { MicButton, appendText } from '../studio/MicButton';

type TextField = 'topic' | 'videoNotes' | 'audience' | 'toneNote';
const LIMIT: Record<TextField, number> = { topic: REEL_LIMITS.topic, videoNotes: REEL_LIMITS.videoNotes, audience: REEL_LIMITS.audience, toneNote: REEL_LIMITS.toneNote };

export function ReelFieldsEditor({ L, locale, idPrefix, value, onChange, topicError, onMessage, audienceNote }: {
  L: Translator; locale: Locale; idPrefix: string; value: ReelFields; onChange: (next: ReelFields) => void;
  topicError?: boolean; onMessage: (text: string, error?: boolean) => void; audienceNote?: string | null;
}) {
  /* The latest value, so dictation results that arrive later append to the current text. */
  const latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);
  const set = (patch: Partial<ReelFields>) => { const next = { ...latest.current, ...patch }; latest.current = next; onChange(next); };

  const label = (k: TextField) => L(`reels.f.${k}` as MessageKey);
  const text = (k: TextField, area: boolean, required = false) => {
    const id = `${idPrefix}-${k}`;
    const common = {
      id, value: value[k], maxLength: LIMIT[k], placeholder: L(`reels.ph.${k}` as MessageKey),
      'aria-invalid': required && topicError ? true : undefined, 'aria-describedby': required && topicError ? `${id}-err` : k === 'audience' && audienceNote ? `${id}-note` : undefined,
    } as const;
    return (
      <div className="field">
        <label htmlFor={id}>{label(k)}{required ? null : <span className="muted small"> · {L('common.optional')}</span>}</label>
        <div className={`mic-wrap${area ? ' is-area' : ''}`}>
          {area
            ? <textarea {...common} rows={3} onChange={(e) => set({ [k]: e.currentTarget.value })} />
            : <input {...common} onChange={(e) => set({ [k]: e.currentTarget.value })} />}
          <MicButton L={L} locale={locale} field={label(k)} onText={(t) => set({ [k]: appendText(latest.current[k], t).slice(0, LIMIT[k]) })} onMessage={onMessage} />
        </div>
        {required && topicError ? <p id={`${id}-err`} className="field-error" role="alert">{L('reels.err.topic')}</p> : null}
        {k === 'audience' && audienceNote ? <p id={`${id}-note`} className="hint">{audienceNote}</p> : null}
      </div>
    );
  };

  return (
    <div className="reel-fields">
      {text('topic', false, true)}
      {text('videoNotes', true)}
      {text('audience', false)}
      <fieldset className="field">
        <legend>{L('reels.f.tone')}<span className="muted small"> · {L('common.optional')}</span></legend>
        <div className="chips">
          {REEL_TONES.map((t) => {
            const on = value.tones.includes(t);
            return (
              <label key={t} className={`chip${on ? ' on' : ''}`}>
                <input type="checkbox" checked={on} onChange={() => set({ tones: on ? latest.current.tones.filter((x) => x !== t) : [...latest.current.tones, t] })} />
                {L(`reels.tone.${t}` as MessageKey)}
              </label>
            );
          })}
        </div>
      </fieldset>
      {text('toneNote', false)}
      <fieldset className="field">
        <legend>{L('reels.f.goal')}</legend>
        <div className="radio-row">
          {REEL_GOALS.map((g) => (
            <label key={g} className="pill-radio">
              <input type="radio" name={`${idPrefix}-goal`} value={g} checked={value.goal === g} onChange={() => set({ goal: g })} />
              <span>{L(`reels.goal.${g}` as MessageKey)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
