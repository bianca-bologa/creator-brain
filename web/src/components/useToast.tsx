'use client';
/* A short status message at the bottom of the screen (prototype U.toast). Announced to screen readers. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

export function useToast(): [ReactNode, (message: string, error?: boolean) => void] {
  const [t, setT] = useState<{ msg: string; error: boolean; on: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((msg: string, error = false) => {
    clearTimeout(timer.current);
    setT({ msg, error, on: true });
    /* Hide, but keep the text while it fades out. */
    timer.current = setTimeout(() => setT((p) => (p ? { ...p, on: false } : p)), error ? 6000 : 3200);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const node = <p className={`toast${t?.on ? ' show' : ''}${t?.error ? ' error' : ''}`} role={t?.error ? 'alert' : 'status'} aria-live="polite">{t?.msg ?? ''}</p>;
  return [node, show];
}
