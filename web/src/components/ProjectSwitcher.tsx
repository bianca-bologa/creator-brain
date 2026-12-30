'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { setActiveProject } from '@/app/actions/preferences';

export function ProjectSwitcher({ id, projects, activeId, labels }: {
  id: string;
  projects: { id: string; name: string }[];
  activeId: string | null;
  labels: { current: string; newProject: string; none: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <label htmlFor={id} className="sr-only">{labels.current}</label>
      <select id={id} value={activeId ?? ''} disabled={pending} onChange={(e) => {
        const v = e.target.value;
        if (v === '__new') { router.push('/onboarding/new'); return; }
        start(async () => { await setActiveProject(v); router.push('/'); router.refresh(); });
      }}>
        {!projects.length && <option value="">{labels.none}</option>}
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="__new">{labels.newProject}</option>
      </select>
    </>
  );
}
