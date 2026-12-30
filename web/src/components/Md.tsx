/* The strategy's tiny markdown, as in the prototype (V.md): one paragraph per line, **bold**. Builds React elements,
   so text is always escaped; there is no HTML injection path. */
import { Fragment } from 'react';

function inline(line: string) {
  const parts = line.split(/\*\*(.+?)\*\*/g);
  return parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <Fragment key={i}>{p}</Fragment>));
}

export function Md({ text }: { text: string }) {
  const lines = String(text || '').split('\n').filter((x) => x.trim());
  return <>{lines.map((l, i) => <p key={i}>{inline(l)}</p>)}</>;
}
