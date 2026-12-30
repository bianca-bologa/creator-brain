/* Every signed-in page. requireUser() verifies the session with Supabase Auth and the allowlist on the server
   (the proxy is only the first gate). */
import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { requireUser } from '@/server/auth/session';
import { aiMode } from '@/server/env';
import { getLocale, getProjectHint, getTheme } from '@/server/preferences';
import { listProjects } from '@/server/repositories/projects';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { db, user } = await requireUser();
  const [locale, theme, hint, projects] = await Promise.all([getLocale(), getTheme(), getProjectHint(), listProjects(db, user.id)]);
  const active = projects.find((p) => p.id === hint) ?? projects[0] ?? null;
  return (
    <AppShell locale={locale} theme={theme} projects={projects.map((p) => ({ id: p.id, name: p.name }))} activeProjectId={active?.id ?? null} aiMode={aiMode()}>
      {children}
    </AppShell>
  );
}
