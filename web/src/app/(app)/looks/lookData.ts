import type { LookData } from '@/lib/looks';
import type { LookView } from '@/server/repositories/looks';

/** Only what the client components need. */
export const toLookData = (l: LookView): LookData => ({ id: l.id, name: l.name, category: l.category, templateId: l.templateId, parts: l.parts, style: l.style, updatedAt: l.updatedAt });
