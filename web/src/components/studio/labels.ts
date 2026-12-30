/* Labels shared by the Studio screens. */
import { formatDate, timeAgo, type MessageKey, type Translator } from '@/i18n';
import type { Locale } from '@/i18n/config';

export const titleOf = (L: Translator, title: string) => title.trim() || L('content.untitled');
export const formatLabel = (L: Translator, id: string) => L(`format.${id}.label` as MessageKey);
export const formatDesc = (L: Translator, id: string) => L(`format.${id}.desc` as MessageKey);
export const statusLabel = (L: Translator, s: 'draft' | 'ready' | 'exported') => L(s === 'exported' ? 'status.exported' : s === 'ready' ? 'status.ready' : 'status.draft');
export const roleLabel = (L: Translator, r: string) => L(`role.${r}` as MessageKey);
export const approachLabel = (L: Translator, a: string) => L(`approach.${a}` as MessageKey);
export const objectiveLabel = (L: Translator, o: string) => L(`obj.${o}` as MessageKey);
export const hookTypeLabel = (L: Translator, t: string) => L(`hooktype.${t}` as MessageKey);
export const captionKindLabel = (L: Translator, k: string) => L(`captionkind.${k}` as MessageKey);
export const ctaTypeLabel = (L: Translator, t: string) => L(`ctatype.${t}` as MessageKey);

/** "Edited 5 minutes ago" within a day, else "Edited 3 January 2027". */
export function editedAgo(L: Translator, locale: Locale, iso: string, now = new Date()) {
  const ms = now.getTime() - new Date(iso).getTime();
  return L('studio.edited', { ago: ms < 86_400_000 ? timeAgo(locale, iso, now) : L('studio.onDate', { date: formatDate(locale, iso) }) });
}

/** "5 minutes ago" within a day, else the date (for "last exported"). */
export function agoOrDate(locale: Locale, iso: string, now = new Date()) {
  return now.getTime() - new Date(iso).getTime() < 86_400_000 ? timeAgo(locale, iso, now) : formatDate(locale, iso);
}
