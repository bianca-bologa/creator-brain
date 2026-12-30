/* Job failures. retryable: requeue with backoff while attempts remain. permanent: the job fails at once. */
export type FailCode =
  | 'invalid_input' | 'media_not_owned' | 'media_missing' | 'media_too_large' | 'media_type'
  | 'timeout' | 'rate_limited' | 'cli_failed' | 'cli_not_found' | 'invalid_output' | 'worker_shutdown' | 'internal';

const PERMANENT: FailCode[] = ['invalid_input', 'media_not_owned', 'media_missing', 'media_too_large', 'media_type', 'cli_not_found'];

export class JobError extends Error {
  readonly code: FailCode;
  constructor(code: FailCode) { super(code); this.name = 'JobError'; this.code = code; }
  get retryable() { return !PERMANENT.includes(this.code); }
}

/** Seconds before the next attempt. attempts is the number already made (1 after the first). */
export function backoffSeconds(code: FailCode, attempts: number): number {
  if (code === 'worker_shutdown') return 0;
  if (code === 'rate_limited') return 900 * Math.min(attempts, 4); // subscription limits reset over hours
  return Math.min(30 * 4 ** Math.max(attempts - 1, 0), 1800);
}
