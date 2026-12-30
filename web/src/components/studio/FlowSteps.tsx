/* The post's steps (prototype V.steps): media, story, angle, content, design, preview, export. Steps that cannot be
   opened yet are plain text; the current one is marked. Works in server and client components. */
import Link from 'next/link';
import type { Translator } from '@/i18n';
import { STEPS, reachableSteps, stepHref, type ResumeInfo, type Step } from '@/lib/content';

const LABEL: Record<Step, Parameters<Translator>[0]> = {
  media: 'step.media', story: 'step.story', angles: 'step.angle', content: 'step.content', editor: 'step.design', preview: 'step.preview', export: 'step.export',
};

export function FlowSteps({ L, post, current }: { L: Translator; post: ResumeInfo; current: Step }) {
  const ok = reachableSteps(post);
  return (
    <ol className="flow-steps" aria-label={L('step.label')}>
      {STEPS.map((s) => {
        const on = s === current;
        return (
          <li key={s} className={on ? 'on' : ''}>
            {ok[s] && !on ? <Link href={stepHref(post.id, s)}>{L(LABEL[s])}</Link> : <span aria-current={on ? 'step' : undefined}>{L(LABEL[s])}</span>}
          </li>
        );
      })}
    </ol>
  );
}
