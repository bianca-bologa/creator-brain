'use client';
/* Dictation for a text field with the browser's Web Speech API (prototype js/speech.js): Chrome, Edge and Safari,
   including on phones. Speech is recognised in the app language (ro-RO or en-GB) and appended to the field. The
   button is hidden where the API is missing. The page's Permissions-Policy allows the microphone for this site only. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Translator } from '@/i18n';
import type { Locale } from '@/i18n/config';

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void;
};
type RecognitionCtor = new () => Recognition;

const ctor = (): RecognitionCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const noSubscribe = () => () => {};

const ERRORS: Record<string, Parameters<Translator>[0]> = {
  'not-allowed': 'speech.err.notAllowed', 'service-not-allowed': 'speech.err.serviceNotAllowed', 'no-speech': 'speech.err.noSpeech',
  network: 'speech.err.network', 'audio-capture': 'speech.err.audioCapture',
};

export function MicButton({ L, locale, field, onText, onMessage }: {
  L: Translator; locale: Locale; field: string; onText: (text: string) => void; onMessage: (text: string, error?: boolean) => void;
}) {
  /* false on the server and during hydration, then whether this browser has the API. */
  const supported = useSyncExternalStore(noSubscribe, () => !!ctor(), () => false);
  const [on, setOn] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const textCb = useRef(onText);
  useEffect(() => { textCb.current = onText; }, [onText]);
  useEffect(() => () => rec.current?.stop(), []);
  if (!supported) return null;
  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const C = ctor();
    if (!C) { onMessage(L('speech.unsupported'), true); return; }
    const r = new C();
    r.lang = locale === 'ro' ? 'ro-RO' : 'en-GB';
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let s = '';
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) s += e.results[i]![0].transcript;
      if (s.trim()) textCb.current(s.trim());
    };
    r.onerror = (e) => { const k = ERRORS[e.error]; if (k) onMessage(L(k), true); };
    r.onend = () => { setOn(false); rec.current = null; };
    try { r.start(); rec.current = r; setOn(true); onMessage(L('speech.listening')); } catch { onMessage(L('speech.startFailed'), true); }
  };
  return (
    <button type="button" className={`mic-btn${on ? ' on' : ''}`} onClick={toggle} aria-pressed={on} aria-label={L('speech.dictate', { field })} title={L('speech.title')}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1a7 7 0 0 0 6-6.9h-2Z" /></svg>
    </button>
  );
}

/** Appends dictated text to a value with a space (or nothing when empty). */
export const appendText = (value: string, add: string) => (value.trim() ? `${value.replace(/\s+$/, '')} ${add}` : add);
