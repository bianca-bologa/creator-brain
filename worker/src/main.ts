/* Entry point: node src/main.ts  (or --once to drain the queue and exit). Reads worker/.env. */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { claudeArgs, runClaude } from './claude.ts';
import { loadConfig } from './config.ts';
import { resultJsonSchema } from './contract.ts';
import { log } from './log.ts';
import { startLoop } from './loop.ts';
import { mockResult } from './mock.ts';
import type { RunModel } from './process.ts';
import { streamJsonLine, systemPrompt, userContent } from './prompts.ts';
import { supabaseQueue } from './queue.ts';

const VERSION = '0.1.0';
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const cfg = loadConfig(process.env);
const queue = supabaseQueue(cfg.SUPABASE_URL, cfg.SUPABASE_SECRET_KEY, cfg.WORKER_ID);

const run: RunModel = cfg.AI_MODE === 'mock'
  ? async (kind, lang, input) => mockResult(kind, input, lang)
  : (kind, lang, input, images, signal) => runClaude({
      bin: cfg.CLAUDE_BIN,
      args: claudeArgs({ model: cfg.CLAUDE_MODEL, schema: resultJsonSchema(kind), system: systemPrompt(kind, lang) }),
      stdin: streamJsonLine(userContent(kind, lang, input, images)),
      timeoutMs: cfg.JOB_TIMEOUT_MS,
      env: process.env,
      ...(signal ? { signal } : {}),
    });

const loop = startLoop({
  queue, log, version: VERSION, once: process.argv.includes('--once'),
  concurrency: cfg.CONCURRENCY, pollMs: cfg.POLL_INTERVAL_MS, graceMs: cfg.SHUTDOWN_GRACE_MS,
  staleAfterSeconds: Math.ceil(cfg.JOB_TIMEOUT_MS / 1000) + 120,
  deps: { run, mode: cfg.AI_MODE, model: cfg.AI_MODE === 'claude' ? cfg.CLAUDE_MODEL : null, maxImageBytes: cfg.MAX_IMAGE_BYTES, log },
});

for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { log.info('worker.stopping', { signal: sig }); loop.stop(); });
process.on('unhandledRejection', () => log.error('unhandled.rejection'));
await loop.done;
process.exit(0);
