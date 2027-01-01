/* The signed-in layout, ported from the prototype shell: a sidebar on desktop; below 900 px a top bar (logo, project,
   theme, settings) and a bottom tab bar (Home, Studio, Create, Looks, More). Server Component; the interactive parts
   are small client components. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/config';
import { translator } from '@/i18n';
import type { Theme } from '@/lib/preferences';
import { Icon, type IconName } from './Icon';
import { LangSwitch } from './LangSwitch';
import { MoreSheet } from './MoreSheet';
import { NavLink } from './NavLink';
import { ProjectSwitcher } from './ProjectSwitcher';
import { SignOutButton } from './SignOutButton';
import { ThemeCycler, ThemeSwitch } from './ThemeSwitch';

type Props = {
  locale: Locale;
  theme: Theme;
  projects: { id: string; name: string }[];
  activeProjectId: string | null;
  aiMode: 'mock' | 'claude';
  children: ReactNode;
};

export function AppShell({ locale, theme, projects, activeProjectId, aiMode, children }: Props) {
  const L = translator(locale);
  const themeLabels = { label: L('theme.label'), system: L('theme.system'), light: L('theme.light'), dark: L('theme.dark') };
  const switcherLabels = { current: L('shell.currentProject'), newProject: L('shell.newProjectOption'), none: L('shell.noProject') };
  const groups: { label: string; items: [string, string, IconName][] }[] = [
    { label: L('nav.g.workspace'), items: [['/', L('nav.dashboard'), 'home'], ['/projects', L('nav.projects'), 'projects']] },
    { label: L('nav.g.create'), items: [['/studio', L('nav.studio'), 'studio'], ['/reels', L('nav.reels'), 'reels'], ['/looks', L('nav.brand'), 'brand'], ['/strategy', L('nav.strategy'), 'strategy']] },
  ];
  const tabs: [string, string, IconName][] = [['/', L('tab.home'), 'home'], ['/studio', L('tab.studio'), 'studio'], ['/create', L('tab.create'), 'plus'], ['/looks', L('tab.looks'), 'brand']];
  const more: [string, string, IconName][] = [['/reels', L('nav.reels'), 'reels'], ['/strategy', L('nav.strategy'), 'strategy'], ['/projects', L('nav.projects'), 'projects'], ['/settings', L('nav.settings'), 'gear']];
  const mockBadge = aiMode === 'mock' ? <Link href="/settings" className="mock-badge" title={L('shell.mockTitle')}>{L('shell.mock')}</Link> : null;

  return (
    <div className="shell">
      <header className="topbar">
        <Link className="topbar-logo" href="/" aria-label={L('shell.logoLabel')}><span className="logo" aria-hidden="true" /></Link>
        <div className="topbar-project">
          <ProjectSwitcher id="projectSelectTop" projects={projects} activeId={activeProjectId} labels={switcherLabels} />
        </div>
        <ThemeCycler initial={theme} names={{ system: themeLabels.system, light: themeLabels.light, dark: themeLabels.dark }} cycleTemplate={L('theme.cycle')} />
        <NavLink href="/settings" className="top-btn" ariaLabel={L('nav.settings')}><Icon name="gear" /></NavLink>
      </header>

      <aside className="sidebar" aria-label={L('shell.main')}>
        <Link className="brand" href="/"><span className="logo" aria-hidden="true" /><span>Creator Brain</span></Link>
        <div className="switcher">
          <ProjectSwitcher id="projectSelect" projects={projects} activeId={activeProjectId} labels={switcherLabels} />
        </div>
        <Link className="btn primary block" href="/create"><Icon name="plus" />{L('common.createContent')}</Link>
        <nav>
          {groups.map((g) => (
            <div key={g.label}>
              <p className="nav-group">{g.label}</p>
              {g.items.map(([href, label, icon]) => <NavLink key={href} href={href} className="nav-link"><Icon name={icon} /><span>{label}</span></NavLink>)}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <NavLink href="/settings" className="nav-link"><Icon name="gear" /><span>{L('nav.settings')}</span></NavLink>
          <div className="row gap-s wrap">
            <ThemeSwitch initial={theme} labels={themeLabels} name="side" />
            <LangSwitch current={locale} label={L('lang.label')} id="lang-side" />
          </div>
          {mockBadge}
          <SignOutButton label={L('shell.signOut')} />
        </div>
      </aside>

      <main className="main" id="main" tabIndex={-1}>{children}</main>

      <nav className="tabbar" aria-label={L('shell.main')}>
        {tabs.map(([href, label, icon]) => (
          <NavLink key={href} href={href} className={`tab-link${href === '/create' ? ' tab-create' : ''}`}>
            <span className="tab-ico"><Icon name={icon} /></span><span>{label}</span>
          </NavLink>
        ))}
        <MoreSheet
          title={L('tab.more')} closeLabel={L('common.close')} pagesLabel={L('shell.morePages')}
          moreHrefs={more.map((m) => m[0])}
          links={more.map(([href, label, icon]) => <NavLink key={href} href={href} className="nav-link"><Icon name={icon} /><span>{label}</span></NavLink>)}
          foot={<>
            <div className="row between gap"><span className="small muted">{L('theme.label')}</span><ThemeSwitch initial={theme} labels={themeLabels} name="sheet" /></div>
            <div className="row between gap"><span className="small muted">{L('lang.label')}</span><LangSwitch current={locale} label={L('lang.label')} id="lang-sheet" /></div>
            {mockBadge}
            <SignOutButton label={L('shell.signOut')} className="btn block" />
          </>}
        />
      </nav>
    </div>
  );
}
