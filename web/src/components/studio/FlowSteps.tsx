/* The post's steps (prototype V.steps): media, story, angle, content, design, preview, export. The current step is
   filled with the accent colour (aria-current="step"), done steps carry a tick on a soft accent, upcoming steps are
   neutral; steps that cannot be opened yet are plain text. Works in server and client components. */
import Link from 'next/link';
import type { Translator } from '@/i18n';
import { STEPS, stepHref, stepStates, type ResumeInfo, type Step } from '@/lib/content';
import { StepList } from '../StepList';

const LABEL: Record<Step, Parameters<Translator>[0]> = {
  media: 'step.media', story: 'step.story', angles: 'step.angle', content: 'step.content', editor: 'step.design', preview: 'step.preview', export: 'step.export',
};

export function FlowSteps({ L, post, current }: { L: Translator; post: ResumeInfo; current: Step }) {
  const st = stepStates(post, current);
  return (
    <StepList className="flow-steps" label={L('step.label')}>
      {STEPS.map((s, i) => {
        const state = st[s];
        const inner = (
          <>
            <b aria-hidden="true">{state === 'done' ? '✓' : i + 1}</b>{L(LABEL[s])}
            {state === 'done' ? <span className="sr-only"> ({L('ob.stepDone')})</span> : state === 'current' ? <span className="sr-only"> ({L('step.current')})</span> : null}
          </>
        );
        return (
          <li key={s} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            {state === 'done' || state === 'open' ? <Link href={stepHref(post.id, s)}>{inner}</Link> : <span>{inner}</span>}
          </li>
        );
      })}
    </StepList>
  );
}
