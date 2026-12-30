'use client';
/* Dashboard: the project's looks as small live previews (prototype ds-strip). */
import Link from 'next/link';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { LookData } from '@/lib/looks';
import { LookCanvas } from './LookCanvas';

export function LookStrip({ locale, looks, defaultLookId }: { locale: Locale; looks: LookData[]; defaultLookId: string | null }) {
  const L = translator(locale);
  return (
    <ul className="ds-strip" role="list">
      {looks.map((d) => (
        <li key={d.id}>
          <Link href={`/looks/${d.id}`} className="ds-mini" aria-label={L('look.editNamed', { name: d.name })}>
            <LookCanvas style={d.style} scene="pool" heading={L('sample.short')} width={120} height={150} />
            <span>{d.name}{d.id === defaultLookId ? <> <span className="tag">{L('look.default')}</span></> : null}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
