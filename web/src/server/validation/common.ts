import { z } from 'zod';

export const Uuid = z.uuid();

/** Single-line text: trimmed, control characters removed, length-limited. */
export const line = (max: number) =>
  z.string().transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).pipe(z.string().max(max));

/** Multi-line text: keeps newlines and tabs, drops other control characters. */
export const paragraph = (max: number) =>
  z.string().transform((s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()).pipe(z.string().max(max));

/** Turns zod issues into { field: code } for forms; never echoes the input back. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.code;
  }
  return out;
}
