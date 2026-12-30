'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { setActiveProject } from '@/app/actions/preferences';

/** Makes a project the active one, then shows its dashboard. */
export function OpenProjectButton({ projectId, label, current }: { projectId: string; label: string; current?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className={`btn small${current ? '' : ' primary'}`} disabled={pending} aria-busy={pending || undefined}
      onClick={() => start(async () => { await setActiveProject(projectId); router.push('/'); router.refresh(); })}>
      {label}
    </button>
  );
}
