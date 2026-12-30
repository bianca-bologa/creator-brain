import type { Metadata } from 'next';
import { timeAgo, translator } from '@/i18n';
import { LangSwitch } from '@/components/LangSwitch';
import { SignOutButton } from '@/components/SignOutButton';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { requireUser } from '@/server/auth/session';
import { aiMode } from '@/server/env';
import { getLocale, getTheme } from '@/server/preferences';
import { getWorkerStatus } from '@/server/repositories/aiJobs';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('nav.settings') };
}

export default async function Settings() {
  const { db, user } = await requireUser();
  const [locale, theme] = await Promise.all([getLocale(), getTheme()]);
  const worker = await getWorkerStatus(db).catch(() => ({ online: false, lastSeenAt: null }));
  const L = translator(locale);
  const mode = aiMode();
  return (
    <div className="page narrow">
      <h1>{L('nav.settings')}</h1>
      <section className="card" aria-labelledby="lgH">
        <h2 id="lgH" className="h3">{L('lang.label')}</h2>
        <div className="set-row"><span>{L('settings.appLang')}</span><LangSwitch current={locale} label={L('lang.label')} id="lang-settings" /></div>
        <p className="muted small mt">{L('settings.langHint')}</p>
      </section>
      <section className="card" aria-labelledby="apH">
        <h2 id="apH" className="h3">{L('settings.appearance')}</h2>
        <div className="set-row"><span>{L('theme.label')}</span>
          <ThemeSwitch initial={theme} labels={{ label: L('theme.label'), system: L('theme.system'), light: L('theme.light'), dark: L('theme.dark') }} name="settings" /></div>
      </section>
      <section className="card" aria-labelledby="aiH">
        <h2 id="aiH" className="h3">{L('settings.ai')}</h2>
        <div className="callout">{L(mode === 'mock' ? 'settings.aiMock' : 'settings.aiClaude')}</div>
        <p className="small" role="status">
          <span className={`dot ${worker.online ? 'on' : 'off'}`} aria-hidden="true" />
          {worker.online && worker.lastSeenAt ? L('settings.workerOnline', { ago: timeAgo(locale, worker.lastSeenAt) })
            : worker.lastSeenAt ? L('settings.workerOffline') : L('settings.workerNever')}
        </p>
      </section>
      <section className="card" aria-labelledby="acH">
        <h2 id="acH" className="h3">{L('settings.account')}</h2>
        <p className="muted">{L('settings.signedInAs', { email: user.email })}</p>
        <SignOutButton label={L('shell.signOut')} className="btn" />
      </section>
    </div>
  );
}
