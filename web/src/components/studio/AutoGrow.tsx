'use client';
/* A textarea that grows with its text, so the whole hook or slide text is always visible. With oneLine, Enter does
   not add a line break (hooks are one line; the text still wraps). The height is set through the DOM, never with a
   style attribute, so the strict CSP holds. */
import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

export function AutoGrow({ oneLine, value, onValue, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string; onValue: (v: string) => void; oneLine?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea ref={ref} rows={1} className="autogrow" value={value} {...rest}
      onKeyDown={(e) => { if (oneLine && e.key === 'Enter') e.preventDefault(); }}
      onChange={(e) => onValue(oneLine ? e.currentTarget.value.replace(/\s*\n+\s*/g, ' ') : e.currentTarget.value)} />
  );
}
