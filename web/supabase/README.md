# Database, Row Level Security and storage

Migrations in `migrations/`, applied in file-name order:

| File | What |
| --- | --- |
| `20261230120000_schema.sql` | Tables for all of Phase 1, `updated_at` and owner triggers, `approve_strategy()` |
| `20261230120100_rls.sql` | RLS and grants for every table |
| `20261230120200_storage.sql` | Private `media` bucket and its policies |
| `20261230120300_ai_jobs.sql` | AI job queue, worker liveness, worker-only functions |
| `20261231090000_onboarding_strategy.sql` | `strategies.ai_job_id` (the job a version came from; unique, so a job is applied once) and `projects.followups_job_id` (the applied follow-up job), both with owner-scoped composite foreign keys to `ai_jobs` (`on delete set null`); index `ai_jobs (project_id, kind, created_at desc)` |
| `20261231120000_looks.sql` | Looks: `style` and `parts` JSONB, `template_id`, at most 50 per project, `projects.default_look_id` must be a look of the same project (triggers) |
| `20261231150000_content_studio.sql` | Content Studio: `content_projects.analysis_job_id` / `angles_job_id` / `generate_job_id` (which job each part came from, owner-scoped composite foreign keys to `ai_jobs`, `on delete set null`), `media_assets.preview_path` (must start with the owner's id, unique), at most 10 media files per post (trigger, locks the post), index `ai_jobs (content_project_id, kind, created_at desc)`, and `apply_generate_job(post, job)`: SECURITY INVOKER, reads the finished job's result itself (the caller cannot inject content), refuses slides that point at photos of another post, idempotent and never applies an older job over a newer one |

They are written to be safe to run again (`if not exists`, `create or replace`, `drop policy if exists`). `web/tests/unit/db/rls.test.ts` runs them twice on real Postgres (PGlite) against a stand-in for Supabase's `auth` and `storage` schemas, and checks every rule below as the `anon`, `authenticated` and `service_role` roles.

## Tables

| Table | One row per | Notes |
| --- | --- | --- |
| `projects` | social account or brand | Project info as columns. The creator profile, audience and objectives are JSONB (`profile`, `audience`, `objectives`): 1:1, mostly optional free text, validated by zod in `src/server/validation/project.ts`, so three extra tables would add joins and no integrity. Plus `followups`, `onboarding_step`, `onboarded`, `default_look_id`. |
| `strategies` | strategy version | `version` (unique per project), `status` draft / approved / archived (at most one draft and one approved per project), `sections` JSONB (the 14 sections with said / hypothesis), `lang`, `source`, `model`. `approve_strategy(id)` archives the previous approved version and approves this one in one transaction. |
| `looks` | saved design system ("Look") | `style` JSONB (fonts, weights, sizes, colours, highlight, text background, shadow, position, margins…), `parts` (pairing / palette / text style ids), `template_id`. Starter templates are code, not rows. At most 50 per project (trigger); `projects.default_look_id` must be a look of the same project (trigger). |
| `content_projects` | post | `format`, `status` draft / ready / exported, `exported_at` (last export), `story` JSONB, proposed `angles`, `chosen_angle`, `look_id`, `hashtags`, `keywords`, `lang`. |
| `media_assets` | uploaded original | `storage_path` (must start with the owner's id), type, size, dimensions, `position`, `analysis` JSONB. Originals are never modified. |
| `slides` | slide | `media_asset_id`, `position`, narrative `role`, `heading`, `body`, per-slide `style` overrides (only what differs from the post's look, plus `offsetY`, the fine vertical shift; validated strictly by the app, read leniently), `notes`, `lang`. |
| `hooks`, `captions`, `ctas` | generated option | Text plus `lang`; `selected` (at most one per post). |
| `ai_jobs` | AI request | See below. |
| `ai_workers` | worker machine | Heartbeat only (`last_seen_at`), no user data. |

Every table has `id`, `user_id`, `created_at`, `updated_at`. The calendar and analytics tables are Phase 2 and are not here yet.

## Row Level Security: how ownership is enforced

1. **Every row carries `user_id`.** It defaults to `auth.uid()`, and a trigger refuses to ever change it.
2. **One rule per table.** The `authenticated` role can select, insert, update and delete only rows where `user_id = (select auth.uid())`. The sub-select makes Postgres evaluate it once per statement, not once per row. `anon` has no privileges on any table.
3. **Children can't point at someone else's parent.** Every child references its parent with a composite foreign key `(parent_id, user_id) → parent(id, user_id)`. Inserting a strategy for another user's project fails the foreign key, because that pair doesn't exist. So "the child's owner is the parent's owner" holds at the database level, without per-row lookups in the policies.
4. **Cascades.** Deleting a project cascades to everything under it. Deleting a look or a photo sets the reference to null on that column only (`on delete set null (look_id)`).
5. **Functions.** Helper functions use `set search_path = ''`. `approve_strategy` is `security invoker`, so RLS applies inside it.
6. **The server checks too.** The app also filters every query on `user_id` (`src/server/repositories/`), verifies the session with Supabase Auth, and checks the allowlist. A mistake in one layer is caught by another.

## AI jobs

- **What a user can do.** A user can insert a job, but only the columns `project_id`, `content_project_id`, `kind`, `input` and `lang` (column-level `GRANT INSERT`). They can read their own jobs. There's no UPDATE or DELETE grant, so `status`, `result`, `error` and `attempts` can't be written by users. The insert policy also requires `status = 'queued'` and no result.
- **Limits.** Inputs are limited to 256 KB. Photos are referenced by storage path, never embedded. A user can have at most 20 unfinished jobs.
- **What only the worker can do.** `claim_ai_job`, `complete_ai_job`, `fail_ai_job` and `worker_heartbeat` are executable by `service_role` only. That is the worker's identity; see `worker/README.md`.
- **Claiming.** `claim_ai_job` takes the oldest due job with `FOR UPDATE SKIP LOCKED`. It first requeues jobs left `running` by a worker that died. `complete` and `fail` only act on jobs that the same worker is running.

## Storage

The `media` bucket is **private**, with a 25 MB limit per file and an image and video MIME allowlist. Policies on `storage.objects` let an authenticated user read, write and delete only objects whose first path segment is their own `auth.uid()`. The app shows photos through short-lived signed URLs. Exports are made in the browser from signed URLs of the originals and are never stored: the bucket only ever holds what was uploaded. Drawing on a canvas needs Storage's CORS header, which hosted Supabase sends by default (see "Storage CORS" in `web/README.md`).

## Applying

Use the SQL editor, pasting each file in order, or the Supabase CLI with a linked project (`npx supabase link --project-ref <ref>` then `npx supabase db push`). See `web/README.md`. You apply them yourself; no script or agent in this repo runs them against your project.
