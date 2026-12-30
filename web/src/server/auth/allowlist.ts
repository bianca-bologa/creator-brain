/* Who may sign in. ALLOWED_EMAILS is a comma-separated list kept in server env only (never in the repo).
   Fails closed: an empty or missing list allows nobody. Matching is case-insensitive on the trimmed address. */
import { z } from 'zod';

const email = z.email();

export function parseAllowlist(raw: string | undefined | null): Set<string> {
  return new Set(
    String(raw ?? '')
      .split(/[,\s;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => email.safeParse(e).success),
  );
}

export function isEmailAllowed(candidate: string | null | undefined, raw: string | undefined | null): boolean {
  if (!candidate) return false;
  const e = candidate.trim().toLowerCase();
  if (!email.safeParse(e).success) return false;
  return parseAllowlist(raw).has(e);
}
