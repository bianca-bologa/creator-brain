-- AI job queue. The app never calls a model: it inserts a job, and the worker on the always-on Mac (worker/) claims
-- it, runs `claude -p` and writes the result back. Owners can create and read their own jobs but can never write
-- status, result, error or attempts: they have INSERT on a few columns only and no UPDATE/DELETE at all.
-- Only the worker identity (service_role, used solely by worker/) may execute the claim/complete/fail functions.

create table if not exists public.ai_jobs (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid(),
  project_id         uuid not null,
  content_project_id uuid,
  kind               text not null check (kind in ('strategy', 'followups', 'image_analysis', 'angles', 'generate')),
  status             text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  input              jsonb not null default '{}'::jsonb
                       check (jsonb_typeof(input) = 'object' and pg_column_size(input) <= 262144),
  result             jsonb check (result is null or jsonb_typeof(result) = 'object'),
  error              text check (error is null or char_length(error) <= 500),
  attempts           smallint not null default 0 check (attempts >= 0),
  max_attempts       smallint not null default 3 check (max_attempts between 1 and 10),
  lang               text not null default 'ro' check (lang in ('ro', 'en')),
  worker_id          text check (worker_id is null or char_length(worker_id) <= 80),
  next_attempt_at    timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  started_at         timestamptz,
  finished_at        timestamptz,
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  foreign key (content_project_id, user_id) references public.content_projects (id, user_id) on delete cascade
);
create index if not exists ai_jobs_queue_idx on public.ai_jobs (next_attempt_at, created_at) where status = 'queued';
create index if not exists ai_jobs_user_idx on public.ai_jobs (user_id, created_at desc);

drop trigger if exists set_updated_at on public.ai_jobs;
create trigger set_updated_at before update on public.ai_jobs for each row execute function public.set_updated_at();
drop trigger if exists keep_owner on public.ai_jobs;
create trigger keep_owner before update on public.ai_jobs for each row execute function public.keep_owner();

-- At most 20 unfinished jobs per user, so a runaway client cannot flood the queue.
create or replace function public.ai_jobs_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.ai_jobs where user_id = new.user_id and status in ('queued', 'running')) >= 20 then
    raise exception 'too many unfinished AI jobs' using errcode = '53400';
  end if;
  return new;
end;
$$;
drop trigger if exists ai_jobs_limit on public.ai_jobs;
create trigger ai_jobs_limit before insert on public.ai_jobs for each row execute function public.ai_jobs_limit();

alter table public.ai_jobs enable row level security;
revoke all on table public.ai_jobs from public, anon, authenticated;
grant select on table public.ai_jobs to authenticated;
grant insert (project_id, content_project_id, kind, input, lang) on table public.ai_jobs to authenticated;

drop policy if exists owner_select on public.ai_jobs;
create policy owner_select on public.ai_jobs for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists owner_insert on public.ai_jobs;
create policy owner_insert on public.ai_jobs for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'queued' and result is null and attempts = 0);

-- ---------- worker liveness, so the UI can say "the AI computer is offline, your job is queued" ----------

create table if not exists public.ai_workers (
  id           text primary key check (char_length(id) <= 80),
  last_seen_at timestamptz not null default now(),
  version      text not null default '' check (char_length(version) <= 40)
);
alter table public.ai_workers enable row level security;
revoke all on table public.ai_workers from public, anon, authenticated;
grant select on table public.ai_workers to authenticated;
drop policy if exists read_all on public.ai_workers;
create policy read_all on public.ai_workers for select to authenticated using (true);

-- ---------- worker functions (service_role only) ----------

-- Requeues jobs whose worker died mid-run, then atomically claims the oldest due job.
create or replace function public.claim_ai_job(p_worker text, p_stale_after_seconds integer default 900)
returns setof public.ai_jobs
language plpgsql
set search_path = ''
as $$
begin
  update public.ai_jobs
     set status = case when attempts >= max_attempts then 'error' else 'queued' end,
         error = 'worker stopped before finishing',
         finished_at = case when attempts >= max_attempts then now() else null end,
         next_attempt_at = now()
   where status = 'running'
     and started_at < now() - make_interval(secs => p_stale_after_seconds);

  return query
  with next_job as (
    select id from public.ai_jobs
     where status = 'queued' and next_attempt_at <= now()
     order by created_at
     for update skip locked
     limit 1
  )
  update public.ai_jobs j
     set status = 'running', started_at = now(), finished_at = null, attempts = j.attempts + 1,
         worker_id = p_worker, error = null
    from next_job
   where j.id = next_job.id
  returning j.*;
end;
$$;

create or replace function public.complete_ai_job(p_id uuid, p_worker text, p_result jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.ai_jobs
     set status = 'done', result = p_result, error = null, finished_at = now()
   where id = p_id and status = 'running' and worker_id = p_worker;
  return found;
end;
$$;

-- p_retry_after_seconds null: permanent failure. Otherwise requeue with backoff while attempts remain.
create or replace function public.fail_ai_job(p_id uuid, p_worker text, p_error text, p_retry_after_seconds integer default null)
returns text
language plpgsql
set search_path = ''
as $$
declare
  new_status text;
begin
  update public.ai_jobs
     set status = case when p_retry_after_seconds is not null and attempts < max_attempts then 'queued' else 'error' end,
         error = left(coalesce(p_error, 'failed'), 500),
         next_attempt_at = now() + make_interval(secs => coalesce(p_retry_after_seconds, 0)),
         finished_at = case when p_retry_after_seconds is not null and attempts < max_attempts then null else now() end
   where id = p_id and status = 'running' and worker_id = p_worker
  returning status into new_status;
  return new_status;
end;
$$;

create or replace function public.worker_heartbeat(p_worker text, p_version text default '')
returns void
language sql
set search_path = ''
as $$
  insert into public.ai_workers (id, last_seen_at, version) values (p_worker, now(), coalesce(p_version, ''))
  on conflict (id) do update set last_seen_at = now(), version = excluded.version;
$$;

revoke all on function public.claim_ai_job(text, integer) from public, anon, authenticated;
revoke all on function public.complete_ai_job(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.fail_ai_job(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.worker_heartbeat(text, text) from public, anon, authenticated;
revoke all on function public.ai_jobs_limit() from public, anon, authenticated;
grant execute on function public.claim_ai_job(text, integer) to service_role;
grant execute on function public.complete_ai_job(uuid, text, jsonb) to service_role;
grant execute on function public.fail_ai_job(uuid, text, text, integer) to service_role;
grant execute on function public.worker_heartbeat(text, text) to service_role;
