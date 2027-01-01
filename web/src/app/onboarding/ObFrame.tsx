/* Shared frame for onboarding steps 1-6 (prototype obHead + obIndicator): header with logo, language and theme, and
   the tappable step indicator. Steps already reached are links; step 6 is reachable once steps 1-5 are submitted. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LangSwitch } from '@/components/LangSwitch';
import { StepList } from '@/components/StepList';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { STEP_IDS } from '@/lib/onboarding';
import type { Theme } from '@/lib/preferences';

export type FrameProject = { id: string; onboarding_step: number; onboarded: boolean } | null;

export function ObFrame({ locale, theme, project, step, hasApproved, wide, children }: {
  locale: Locale; theme: Theme; project: FrameProject; step: number; hasApproved: boolean; wide?: boolean; children: ReactNode;
}) {
  const L = translator(locale);
  const editing = !!project?.onboarded;
  const reached = Math.max(project?.onboarding_step ?? 1, step === 6 ? 5 : 0);
  return (
    <div className={`onboarding${wide ? ' wide' : ''}`}>
      <header className="ob-head">
        <Link className="brand" href="/"><span className="logo" aria-hidden="true" /><span>Creator Brain</span></Link>
        <div className="row gap-s wrap">
          <ThemeSwitch initial={theme} labels={{ label: L('theme.label'), system: L('theme.system'), light: L('theme.light'), dark: L('theme.dark') }} name="ob" />
          <LangSwitch current={locale} label={L('lang.label')} id="lang-ob" />
          {editing && step < 6 ? <Link className="btn ghost small" href="/">{L('ob.doneEditing')}</Link> : null}
        </div>
      </header>
      <StepList className="ob-steps" label={L('ob.progress')}>
        {STEP_IDS.map((id, i) => {
          const n = i + 1;
          const can = !!project && n !== step && (n < 6 ? n <= reached : project.onboarded && !hasApproved);
          const cls = n === step ? 'on' : n < step ? 'done' : '';
          const inner = (
            <>
              <b aria-hidden="true">{n < step ? '✓' : n}</b><span className="ob-label">{L(`ob.step.${id}`)}</span>
              {n < step ? <span className="sr-only"> ({L('ob.stepDone')})</span> : n === step ? <span className="sr-only"> ({L('step.current')})</span> : null}
            </>
          );
          return (
            <li key={id} className={cls} aria-current={n === step ? 'step' : undefined}>
              {can ? <Link href={`/onboarding/${project.id}/${n}`}>{inner}</Link> : <span>{inner}</span>}
            </li>
          );
        })}
      </StepList>
      {children}
    </div>
  );
}
