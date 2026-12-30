import { hostname } from 'node:os';
import { z } from 'zod';

const int = (min: number, max: number, def: number) => z.coerce.number().int().min(min).max(max).default(def);

export const ConfigSchema = z.object({
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_SECRET_KEY: z.string().min(20),
  AI_MODE: z.enum(['mock', 'claude']).default('mock'),
  CLAUDE_BIN: z.string().min(1).default('claude'),
  CLAUDE_MODEL: z.string().regex(/^[a-z0-9.\-[\]]{1,60}$/i).default('sonnet'),
  WORKER_ID: z.string().regex(/^[a-z0-9-]{1,40}$/i).default(hostname().replace(/[^a-z0-9-]/gi, '-').slice(0, 40) || 'worker'),
  CONCURRENCY: int(1, 4, 1),
  POLL_INTERVAL_MS: int(1000, 300_000, 5000),
  JOB_TIMEOUT_MS: int(10_000, 1_800_000, 240_000),
  SHUTDOWN_GRACE_MS: int(0, 120_000, 15_000),
  MAX_IMAGE_BYTES: int(10_000, 20_000_000, 5_000_000),
});
export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const r = ConfigSchema.safeParse(env);
  if (!r.success) {
    // Names only, never values.
    throw new Error(`invalid worker config: ${r.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  }
  return r.data;
}
