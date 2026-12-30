/* Looks on the server: the Looks page data, create from a starter, duplicate, delete, set default, save.
   Names are written in the project's UI language on the server. The first look of a project becomes its default
   (like the prototype); deleting the default hands it to the most recent remaining look. Posts that used a deleted
   look fall back to the project's default (content_projects.look_id becomes null). */
import 'server-only';
import { translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { BLANK_STARTER, starter } from '@/lib/looks/blocks';
import type { AuthedContext } from '../auth/session';
import { RepoError } from '../repositories/errors';
import { createLook, deleteLook, getLook, listLooks, lookUsage, saveLook, setDefaultLook, type LookView } from '../repositories/looks';
import { getProject } from '../repositories/projects';
import { StarterId } from '../validation/look';

export type LooksPage = { looks: LookView[]; defaultLookId: string | null; usage: Record<string, number> };

/** The default look id, repaired when it points at nothing (null) while looks exist. */
const effectiveDefault = (stored: string | null, looks: LookView[]) => (stored && looks.some((l) => l.id === stored) ? stored : null);

export async function loadLooks(ctx: AuthedContext, projectId: string): Promise<LooksPage> {
  const [project, looks, usage] = await Promise.all([
    getProject(ctx.db, ctx.user.id, projectId), listLooks(ctx.db, ctx.user.id, projectId), lookUsage(ctx.db, ctx.user.id, projectId),
  ]);
  return { looks, defaultLookId: effectiveDefault(project.default_look_id, looks), usage };
}

/** A look in one of the user's projects, with whether it is that project's default. */
export async function loadLook(ctx: AuthedContext, lookId: string): Promise<{ look: LookView; isDefault: boolean; projectName: string }> {
  const look = await getLook(ctx.db, ctx.user.id, lookId);
  const project = await getProject(ctx.db, ctx.user.id, look.projectId);
  return { look, isDefault: project.default_look_id === look.id, projectName: project.name };
}

const clip = (s: string, max = 80) => (s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s);

/** Creates the creator's own copy of a starter look ("Build a new look" is the blank starter, named "New look"). */
export async function createFromStarter(ctx: AuthedContext, projectId: string, templateId: string | null, locale: Locale): Promise<LookView> {
  const L = translator(locale);
  const blank = templateId === null;
  const t = starter(blank ? BLANK_STARTER : StarterId.parse(templateId));
  if (!t) throw new RepoError('not_found');
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  const tName = L(`template.${t.id}.name` as Parameters<typeof L>[0]);
  const first = project.creator_name.trim().split(/\s+/)[0] ?? '';
  const name = blank ? L('look.newName') : first ? L('look.ownName', { first, name: tName }) : tName;
  const look = await createLook(ctx.db, ctx.user.id, project.id, { name: clip(name), category: 'all', templateId: t.id, parts: { ...t.parts }, style: { ...t.style } });
  if (!project.default_look_id) await setDefaultLook(ctx.db, ctx.user.id, project.id, look.id);
  return look;
}

export async function duplicateLook(ctx: AuthedContext, projectId: string, lookId: string, locale: Locale): Promise<LookView> {
  const src = await getLook(ctx.db, ctx.user.id, lookId);
  if (src.projectId !== projectId) throw new RepoError('not_found');
  return createLook(ctx.db, ctx.user.id, projectId, {
    name: clip(translator(locale)('look.copyName', { name: src.name })), category: src.category, templateId: src.templateId, parts: src.parts, style: src.style,
  });
}

export async function removeLook(ctx: AuthedContext, projectId: string, lookId: string): Promise<void> {
  const look = await getLook(ctx.db, ctx.user.id, lookId);
  if (look.projectId !== projectId) throw new RepoError('not_found');
  const project = await getProject(ctx.db, ctx.user.id, projectId);
  await deleteLook(ctx.db, ctx.user.id, look.id);
  if (project.default_look_id === look.id || !project.default_look_id) {
    const [next] = await listLooks(ctx.db, ctx.user.id, projectId);
    await setDefaultLook(ctx.db, ctx.user.id, projectId, next?.id ?? null);
  }
}

export async function makeDefault(ctx: AuthedContext, projectId: string, lookId: string): Promise<void> {
  await setDefaultLook(ctx.db, ctx.user.id, projectId, lookId);
}

export async function saveBuilder(ctx: AuthedContext, lookId: string, input: unknown): Promise<LookView> {
  return saveLook(ctx.db, ctx.user.id, lookId, input);
}
