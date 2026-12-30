import Link from 'next/link';
import { OpenProjectButton } from '@/components/OpenProjectButton';
import { formatDate, translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { ProjectSummary } from '@/server/repositories/projects';

export function ProjectList({ projects, locale, activeId }: { projects: ProjectSummary[]; locale: Locale; activeId: string | null }) {
  const L = translator(locale);
  return (
    <ul className="project-grid" role="list">
      {projects.map((p) => (
        <li key={p.id} className="card">
          <div className="project-card">
            <h2>{p.name}</h2>
            <div className="meta">
              <span className="tag">{L(`platform.${p.platform}`)}</span>
              <span>{p.followers == null ? L('common.followersUnknown') : L('common.followers', { n: p.followers })}</span>
              {!p.onboarded ? <span className="badge warn">{L('dash.setupIncomplete')}</span> : null}
            </div>
            <p className="small muted">{L('dash.updated', { date: formatDate(locale, p.updated_at) })}</p>
            <div className="row gap wrap mt">
              {p.onboarded
                ? <OpenProjectButton projectId={p.id} label={L(p.id === activeId ? 'projects.openCurrent' : 'common.open')} current={p.id === activeId} />
                : <Link className="btn small primary" href={`/onboarding/${p.id}`}>{L('projects.continue')}</Link>}
            </div>
          </div>
        </li>
      ))}
      <li><Link className="card project new" href="/onboarding/new"><span><span className="plus" aria-hidden="true">+</span>{L('projects.new')}</span></Link></li>
    </ul>
  );
}
