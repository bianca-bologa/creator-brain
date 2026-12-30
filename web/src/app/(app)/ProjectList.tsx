import Link from 'next/link';
import { formatDate, translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { ProjectSummary } from '@/server/repositories/projects';

export function ProjectList({ projects, locale }: { projects: ProjectSummary[]; locale: Locale }) {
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
          </div>
        </li>
      ))}
      <li><Link className="card project new" href="/projects/new"><span><span className="plus" aria-hidden="true">+</span>{L('projects.new')}</span></Link></li>
    </ul>
  );
}
