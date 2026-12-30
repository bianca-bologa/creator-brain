import Link from 'next/link';
import { translator } from '@/i18n';
import { getLocale } from '@/server/preferences';

export default async function NotFound() {
  const L = translator(await getLocale());
  return (
    <main className="auth" id="main">
      <div />
      <div className="auth-main">
        <div className="auth-card">
          <h1>{L('notfound.h1')}</h1>
          <p><Link href="/">{L('notfound.back')}</Link></p>
        </div>
      </div>
      <div />
    </main>
  );
}
