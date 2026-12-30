import type { Metadata } from 'next';
import { translator } from '@/i18n';
import { PLATFORMS } from '@/shared/ai/schemas';
import { getLocale } from '@/server/preferences';
import { NewProjectForm } from './NewProjectForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale())('projects.new') };
}

export default async function NewProject() {
  const L = translator(await getLocale());
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>{L('projects.new')}</h1><p className="lede">{L('projects.newLede')}</p></div></div>
      <NewProjectForm
        labels={{ name: L('projects.name'), nameHint: L('projects.nameHint'), creator: L('projects.creator'), optional: L('common.optional'), platform: L('projects.platform'), create: L('projects.create'), creating: L('projects.creating'), errName: L('projects.err.name'), errGeneric: L('projects.err.generic') }}
        platforms={PLATFORMS.map((p) => ({ id: p, label: L(`platform.${p}`) }))}
      />
    </div>
  );
}
