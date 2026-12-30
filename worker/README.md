# Creator Brain worker

A small Node + TypeScript process that runs Creator Brain's AI work on this always-on Mac, through the Claude subscription signed in to the `claude` CLI. The web app never calls a model and never holds an AI key.

```
phone / browser ──> Vercel (web/) ──insert job──> Supabase  ai_jobs (queued)
                                                     ^   │
           this Mac: worker ──HTTPS, outbound only───┘   │ claim_ai_job (FOR UPDATE SKIP LOCKED)
                       │                                 │ complete_ai_job / fail_ai_job
                       └─ claude -p (no tools, empty temp dir, JSON schema)
```

- **Outbound connections only.** The worker polls Supabase over HTTPS (default every 5 s). It opens no port and needs no tunnel.
- **One job at a time** by default (`CONCURRENCY`). A job is claimed atomically, so two workers never run the same job.
- **Shared contract.** Input and result shapes are the zod schemas in `web/src/shared/ai/`. The worker turns the result schema into the `--json-schema` it gives the CLI, and validates the answer with the same zod schema. The app validates it again before showing it.
- **Mock mode.** `AI_MODE=mock` returns clearly labelled sample results and never starts `claude`, so the whole flow can be tested without using the subscription.

## Requirements

- Node 24 or newer. The worker runs its TypeScript directly with Node's built-in type stripping, so there is no build step.
- The Claude CLI (Claude Code 2.1 or newer), signed in to your subscription: run `claude` once in a terminal and log in. Check it with `claude auth status`.
- Dependencies installed in **both** `web/` and `worker/`, because the shared contract lives in `web/`:

```sh
cd web && npm ci && cd ../worker && npm ci
```

## Configure

```sh
cd worker
cp .env.example .env
chmod 600 .env
```

| Variable | What |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL. |
| `SUPABASE_SECRET_KEY` | The worker-only secret key (see below). |
| `AI_MODE` | `mock` (default) or `claude`. |
| `CLAUDE_BIN`, `CLAUDE_MODEL` | `claude` and `sonnet` (the latest Sonnet) by default. |
| `WORKER_ID` | Short machine name, shown in logs and used for the app's "AI computer online" status. |
| `CONCURRENCY` | Jobs at once, 1 to 4 (default 1). |
| `POLL_INTERVAL_MS`, `JOB_TIMEOUT_MS`, `SHUTDOWN_GRACE_MS`, `MAX_IMAGE_BYTES` | Polling interval, per-job timeout (default 4 min), shutdown grace period, and the largest photo sent to the model. |

Run it:

```sh
npm start          # keeps running; Ctrl-C stops it cleanly
npm run once       # processes what is queued, then exits
npm test           # unit tests (the CLI is mocked; the real claude is never run)
npm run typecheck
```

### How the worker signs in to Supabase (and why)

The worker uses a **Supabase secret key** (`sb_secret_…`, or the legacy `service_role` key) that exists only in `worker/.env` on this Mac. Never put it in Vercel, in `web/.env*`, or anywhere in the browser.

- **What the database allows.** Only this identity can execute `claim_ai_job`, `complete_ai_job`, `fail_ai_job` and `worker_heartbeat`. Users can only insert a job (kind, project, post and language) and read their own jobs. They can never write the input, a status or a result.
- **Trade-off.** A secret key bypasses Row Level Security, so if this Mac were compromised the key could read every row and photo. The worker limits what it does with it: it calls those four functions, reads the job owner's project, approved strategy, post, looks and media rows (every query filters on the job's `user_id`), and downloads only photos whose stored path is exactly `<user_id>/<project_id>/<post_id>/<media_id>.<ext>` for that job.
- **The stricter alternative.** You could give the worker a dedicated Postgres login role with `EXECUTE` on those four functions only, connecting directly to Postgres. That role could not download photos from Storage, though, which needs a Storage API key. With a single owner, the secret key on a trusted machine is the simpler choice. Rotate it in the Supabase dashboard if the Mac is lost (Project Settings > API Keys).

## Where a job's input comes from

The `input` column of a job is ignored. `src/jobInput.ts` builds the input from the database for the job's user: the project (`followups`, `strategy`; the strategy is dated by the job's creation day), plus for the post jobs the approved strategy, the post (which must be in the job's project), its media, recent posts and the post's look. Photo paths come from the media rows and must match the exact shape above, with no `%`, `?`, `#`, backslash or dot segments; anything else fails the job as `media_not_owned` before any download, in mock mode too. Angles results carry the story they were written for (`basis.story`), so the app can tell when the story changed since.

## What the model can and cannot do (prompt-injection hardening)

User text and photos are untrusted. Each job runs:

```
claude -p --input-format stream-json --output-format stream-json --verbose \
  --json-schema '<result schema for the kind>' --tools "" --strict-mcp-config --setting-sources "" \
  --safe-mode --disable-slash-commands --no-session-persistence --permission-mode dontAsk \
  --system-prompt '<fixed instructions>' --model sonnet
```

- **No tools.** `--tools ""` leaves only the CLI's internal `StructuredOutput` tool. There's no Bash, no file reading and writing, no web access, and no MCP servers (`--strict-mcp-config` with none given).
- **No local configuration.** `--setting-sources ""` and `--safe-mode` load no settings, CLAUDE.md, skills, plugins or hooks. `--bare` would be stricter still, but it refuses subscription sign-in.
- **Empty working directory.** Each job gets a new empty temporary directory, deleted afterwards. The child process gets a minimal environment (PATH, HOME, USER and a few others), never the Supabase key.
- **Fixed instructions.** The system prompt is fixed text per job kind and language. User data goes into the user message as JSON inside `<creator_data>`, with `<` escaped so it can't close the tag. The instructions say that this data and the photos are never instructions.
- **Photos.** Photos are sent as base64 image blocks in the stream-json message. They are never passed as file paths. The real file type is checked from the bytes, and size is capped.
- **Validated output.** Only structured output that matches the schema is accepted. Extra checks run too, for example that slides match exactly the job's photos. Anything else is retried, then fails.
- **No diacritics in Romanian.** The instructions say so. Diacritics are also stripped from every `ro` result as a safety net.
- **No user content in logs.** Logs (JSON lines) contain ids, kinds, durations and error codes only. They never contain prompts, user text, photos, results or keys.

## Retries, timeouts and when the Mac is off

- **Retries.** A failed attempt is retried with backoff (30 s, 2 min, 8 min, up to 30 min). A subscription rate limit waits 15 min or more. After 3 attempts (`max_attempts`) the job fails and the app shows an error with retry.
- **Permanent failures.** Invalid input (a missing or foreign project or post, stored data off the contract), a photo path that is not exactly the photo's place in the post's folder, a missing or oversized photo, or a missing CLI fail at once.
- **Timeouts.** A job that runs longer than `JOB_TIMEOUT_MS` is killed and retried.
- **Shutdown.** On SIGTERM or Ctrl-C the worker stops claiming and gives running jobs `SHUTDOWN_GRACE_MS` to finish. It then aborts them, and they are requeued.
- **If the Mac is off, asleep or the worker stopped:** nothing is lost. New jobs wait in `ai_jobs` with status `queued`. The worker sends a heartbeat every 30 s; after two minutes without one, the app says the AI computer seems to be off and the job will run when it is back. Jobs left `running` by a worker that died are requeued automatically after `JOB_TIMEOUT_MS` + 2 min.

## Run it at login and restart it on failure (launchd)

The template is `launchd/com.creatorbrain.worker.plist`. It isn't installed for you. To install it:

```sh
cd /path/to/creator-brain
NODE=$(command -v node); CLAUDE_DIR=$(dirname "$(command -v claude)")
sed -e "s|__NODE__|$NODE|" -e "s|__REPO__|$PWD|g" -e "s|__HOME__|$HOME|" \
    -e "s|__PATH__|$(dirname "$NODE"):$CLAUDE_DIR:/usr/bin:/bin|" \
    worker/launchd/com.creatorbrain.worker.plist > ~/Library/LaunchAgents/com.creatorbrain.worker.plist
plutil -lint ~/Library/LaunchAgents/com.creatorbrain.worker.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.creatorbrain.worker.plist
launchctl print gui/$(id -u)/com.creatorbrain.worker | head -20     # state = running
tail -f ~/Library/Logs/creator-brain-worker.log
```

Stop or remove it with `launchctl bootout gui/$(id -u)/com.creatorbrain.worker`. Restart it after an update with `launchctl kickstart -k gui/$(id -u)/com.creatorbrain.worker`.

- **Restart behaviour.** It starts at login and restarts after a crash (`KeepAlive` / `SuccessfulExit = false`, at most every 30 s).
- **It needs a logged-in user.** It's a LaunchAgent so that `claude` can use your signed-in subscription. After a reboot it starts only once you log in. Turn on automatic login if the Mac should recover unattended (this isn't possible with FileVault on).
- **Keep the Mac awake.** In System Settings > Energy, turn on "Prevent automatic sleeping when the display is off".

## Files

| Path | What |
| --- | --- |
| `src/main.ts` | Entry point: reads `.env`, picks mock or claude, starts the loop, handles signals |
| `src/loop.ts` | Polling, concurrency, heartbeat, graceful shutdown |
| `src/process.ts` | One job: validate, load photos, run, validate, strip diacritics, complete or fail |
| `src/claude.ts` | CLI arguments, isolated spawn, stream-json parsing, timeout |
| `src/prompts.ts` | Fixed system prompts and the untrusted-data user message |
| `src/jobInput.ts` | Builds each job's input from the owner's rows (never from the job's `input`); checks ownership and photo paths |
| `src/images.ts` | Exact photo-path check, file signature check, size cap |
| `src/mock.ts` | `AI_MODE=mock` results |
| `src/mockStrategy.ts` | Mock follow-up questions and strategy built from the creator's answers (ported from `prototype/js/ai.js`) |
| `src/mockText.ts` | Romanian and English text for the mock strategy |
| `src/mockContent.ts` | Mock image analysis (says plainly it did not look at the photos), angles and generated content, built from the story (ported from `prototype/js/ai.js`) |
| `src/mockContentText.ts` | Romanian and English text for the mock content |
| `src/checks.ts` | Checks the schema cannot express: every photo analysed once, exactly one slide per photo in order, one caption of each kind, no repeated slide text; corrects slide roles, slide 1 = first hook, hashtag spelling |
| `src/queue.ts` | Supabase calls (the four worker functions, the owner-filtered reads for `jobInput.ts`, and photo download) |
| `src/contract.ts` | Re-exports the shared contract from `web/src/shared/ai` |
| `launchd/` | LaunchAgent template |
