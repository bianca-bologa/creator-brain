'use client';
/* The list of a step indicator (content steps, onboarding steps). On phones the list is one line that scrolls
   sideways; on first paint the current step (aria-current="step") is scrolled to the middle of that line, so the
   person sees where they are without swiping. Only the list scrolls, never the page. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function StepList({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const ol = ref.current;
    const on = ol?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!ol || !on || ol.scrollWidth <= ol.clientWidth) return;
    const left = on.offsetLeft - (ol.clientWidth - on.offsetWidth) / 2;
    ol.scrollTo({ left: Math.max(0, left), behavior: 'instant' });
  }, []);
  return <ol ref={ref} className={className} aria-label={label}>{children}</ol>;
}
