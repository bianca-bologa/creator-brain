'use client';
/* Debounced autosave. Edits are queued by key (the newest value per key wins) and sent after a short pause, on
   flush() (before leaving the step) and when the page is hidden. A failed save keeps the edit queued for the next try. */
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export function useAutosave<V>(send: (key: string, value: V) => Promise<boolean>, delay = 700) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const queue = useRef(new Map<string, V>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; }, [send]);

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current) await running.current;
    if (!queue.current.size) return true;
    const batch = [...queue.current.entries()];
    queue.current.clear();
    setStatus('saving');
    running.current = (async () => {
      let ok = true;
      for (const [k, v] of batch) {
        const done = await sendRef.current(k, v).catch(() => false);
        if (!done) { ok = false; if (!queue.current.has(k)) queue.current.set(k, v); }
      }
      return ok;
    })();
    const ok = await running.current;
    running.current = null;
    setStatus(ok ? (queue.current.size ? 'pending' : 'saved') : 'error');
    return ok;
  }, []);

  const put = useCallback((key: string, value: V) => {
    queue.current.set(key, value);
    setStatus('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, delay);
  }, [delay, flush]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); clearTimeout(timer.current); };
  }, [flush]);

  return { put, flush, status };
}

export const saveLabelKey = (s: SaveStatus) =>
  s === 'saving' || s === 'pending' ? 'common.saving' as const : s === 'error' ? 'common.notSaved' as const : s === 'saved' ? 'common.saved' as const : null;
