'use client';
/* Moving between slides: swipe on touch screens, ← → keys (not while typing in a field), and keeping ?slide=N in the
   address so a reload or a shared link opens the same slide. */
import { useCallback, useEffect, useRef, type TouchEvent } from 'react';

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};
export const isTyping = typing;

/** Touch handlers for an element: a clear horizontal swipe calls go(+1) (to the left) or go(-1). */
export function useSwipe(go: (dir: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = useCallback((e: TouchEvent) => {
    const t = e.touches[0];
    start.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
  }, []);
  const onTouchEnd = useCallback((e: TouchEvent) => {
    const s = start.current, t = e.changedTouches[0];
    start.current = null;
    if (!s || !t) return;
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, [go]);
  return { onTouchStart, onTouchEnd };
}

/** ← → anywhere on the page except in form fields. */
export function useArrowKeys(go: (dir: 1 | -1) => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || typing(e.target)) return;
      if ((e.target as HTMLElement | null)?.closest?.('[role=tablist], [role=radiogroup], fieldset')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [go]);
}

/** Keeps ?slide=N (1-based) in the address without navigating. */
export function useSlideParam(i: number) {
  useEffect(() => {
    const u = new URL(window.location.href);
    const want = String(i + 1);
    if (u.searchParams.get('slide') === want) return;
    u.searchParams.set('slide', want);
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, [i]);
}
