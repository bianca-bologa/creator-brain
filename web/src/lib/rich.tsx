/* Puts React elements into a translated string: rich('Marked {said}', { said: <span/> }). The template is plain
   text from the dictionaries; elements replace {name} placeholders. */
import { Fragment, type ReactNode } from 'react';

export function rich(template: string, parts: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/g).map((seg, i) => {
    const m = /^\{(\w+)\}$/.exec(seg);
    return <Fragment key={i}>{m && m[1] && m[1] in parts ? parts[m[1]] : seg}</Fragment>;
  });
}
