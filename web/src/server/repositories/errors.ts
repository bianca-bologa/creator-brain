/* Repository errors carry a code the UI can translate; database messages are logged, never shown to the user. */
export class RepoError extends Error {
  constructor(public readonly code: 'not_found' | 'conflict' | 'limit' | 'db', message?: string) {
    super(message ?? code);
    this.name = 'RepoError';
  }
}

export function fromPostgrest(error: { code?: string; message?: string } | null): RepoError {
  const code = error?.code;
  if (code === 'PGRST116') return new RepoError('not_found');
  if (code === '23505') return new RepoError('conflict');
  if (code === '53400') return new RepoError('limit');
  return new RepoError('db', error?.message);
}
