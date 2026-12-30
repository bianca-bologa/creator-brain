import type { Metadata } from 'next';
import { translator } from '@/i18n';
import { LangSwitch } from '@/components/LangSwitch';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { getLocale, getTheme } from '@/server/preferences';
import { safeNext } from '@/server/auth/magicLink';
import { LoginForm } from './LoginForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('login.title') };
}

const ERRORS = { link: 'login.err.link', not_allowed: 'login.err.notAllowed', config: 'login.err.config' } as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [locale, theme, sp] = await Promise.all([getLocale(), getTheme(), searchParams]);
  const L = translator(locale);
  const errKey = typeof sp.error === 'string' && sp.error in ERRORS ? ERRORS[sp.error as keyof typeof ERRORS] : null;
  const next = safeNext(typeof sp.next === 'string' ? sp.next : '/');
  const labels = {
    email: L('login.email'), placeholder: L('login.placeholder'), submit: L('login.submit'), sending: L('login.sending'), sentTitle: L('login.sentTitle'),
    sentText: L('login.sentText'), again: L('login.again'),
    errors: { email: L('login.err.email'), rate: L('login.err.rate'), generic: L('login.err.generic'), config: L('login.err.config') },
  };
  return (
    <main className="auth" id="main">
      <header className="auth-top">
        <span className="brand"><span className="logo" aria-hidden="true" /><span>Creator Brain</span></span>
        <div className="auth-tools">
          <ThemeSwitch initial={theme} labels={{ label: L('theme.label'), system: L('theme.system'), light: L('theme.light'), dark: L('theme.dark') }} name="login" />
          <LangSwitch current={locale} label={L('lang.label')} id="lang-login" />
        </div>
      </header>
      <div className="auth-main">
        <section className="auth-card" aria-labelledby="loginH">
          <h1 id="loginH">{L('login.h1')}</h1>
          <p className="lede">{L('login.lede')}</p>
          {sp.signed_out ? <div className="callout ok" role="status">{L('login.signedOut')}</div> : null}
          {errKey ? <div className="callout error" role="alert">{L(errKey)}</div> : null}
          <LoginForm labels={labels} next={next} />
        </section>
      </div>
      <p className="auth-foot">{L('login.invite')}</p>
    </main>
  );
}
