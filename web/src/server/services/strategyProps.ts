/* Turns the server-side strategy state into the serialisable props of the StrategyView client component. */
import 'server-only';
import type { StrategyViewProps } from '@/components/StrategyView';
import type { Locale } from '@/i18n/config';
import type { StrategyView as Version } from '../repositories/strategies';
import type { StrategyState } from './strategy';

const doc = (v: Version | null) => (v ? { id: v.id, version: v.version, doc: v.doc, source: v.source, updatedAt: v.updatedAt, approvedAt: v.approvedAt } : null);

export function toStrategyProps(s: StrategyState, locale: Locale, mode: 'onboarding' | 'page', flags: { justApproved?: boolean; savedProfile?: boolean; hasLooks?: boolean }): StrategyViewProps {
  return {
    locale, mode, projectId: s.project.id, projectName: s.project.name,
    draft: doc(s.draft), approved: doc(s.approved), history: s.history,
    job: s.job ? { id: s.job.id, status: s.job.status } : null,
    justApproved: !!flags.justApproved, savedProfile: !!flags.savedProfile, hasLooks: !!flags.hasLooks,
  };
}
