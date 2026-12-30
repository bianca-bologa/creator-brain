'use client';
/* Text shown in a given font (font pickers, pairings). The font is set through the CSSOM after mount, not with an
   inline style attribute, which the production CSP blocks. */
import { useCallback, type ReactNode } from 'react';

export function FontText({ family, weight, italic, className, children }: { family: string; weight?: number; italic?: boolean; className?: string; children: ReactNode }) {
  const ref = useCallback((el: HTMLSpanElement | null) => {
    if (!el) return;
    el.style.fontFamily = family;
    el.style.fontWeight = weight ? String(weight) : '';
    el.style.fontStyle = italic ? 'italic' : '';
  }, [family, weight, italic]);
  return <span ref={ref} className={className}>{children}</span>;
}
