import type { Translator } from '@/i18n';

/** Labels for AiJobStatus in the current language. */
export const jobLabels = (L: Translator) => ({
  queued: L('job.queued'), queuedOffline: L('job.queuedOffline'), running: L('job.running'), done: L('job.done'),
  error: L('job.error', { reason: '' }).trim(), mock: L('job.mock'), retry: L('common.retry'),
});
