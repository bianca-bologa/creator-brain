'use client';
import { useActionState, useState } from 'react';
import { Icon } from '@/components/Icon';
import { requestMagicLink, type LoginState } from './actions';

type Labels = {
  email: string; placeholder: string; submit: string; sending: string; sentTitle: string; sentText: string; again: string;
  errors: Record<'email' | 'rate' | 'generic' | 'config', string>;
};

export function LoginForm({ labels, next }: { labels: Labels; next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestMagicLink, null);
  const [reset, setReset] = useState(0);
  /* Controlled, because React resets uncontrolled fields after a form action: keep what was typed on errors. */
  const [email, setEmail] = useState('');
  const sent = state?.ok && reset === 0;

  if (sent) {
    return (
      <div role="status">
        <div className="sent-ico" aria-hidden="true"><Icon name="mail" /></div>
        <h2 className="h3">{labels.sentTitle}</h2>
        <p className="muted">{labels.sentText.replace('{email}', state.email)}</p>
        <button type="button" className="btn block" onClick={() => setReset((n) => n + 1)}>{labels.again}</button>
      </div>
    );
  }
  const error = state && !state.ok ? labels.errors[state.error] : null;
  return (
    <form action={(fd) => { setReset(0); return action(fd); }} noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="email">{labels.email}</label>
        <input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          required maxLength={254} placeholder={labels.placeholder} aria-invalid={error ? true : undefined} aria-describedby={error ? 'email-err' : undefined} />
        {error ? <p className="field-error" id="email-err" role="alert">{error}</p> : null}
      </div>
      <button type="submit" className="btn primary block" disabled={pending}>{pending ? labels.sending : labels.submit}</button>
    </form>
  );
}
