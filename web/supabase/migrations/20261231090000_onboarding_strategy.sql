-- Step 2: onboarding follow-ups and AI strategy drafts.
-- An AI job's result is applied to the project exactly once: the strategy draft and the project remember which job
-- they came from. Both references are composite foreign keys (job_id, user_id) -> ai_jobs (id, user_id), so a row can
-- only ever point at a job of its own owner. Deleting a job only clears the reference.
-- Safe to run again.

alter table public.strategies add column if not exists ai_job_id uuid;
alter table public.projects add column if not exists followups_job_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'strategies_ai_job_fk') then
    alter table public.strategies
      add constraint strategies_ai_job_fk foreign key (ai_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (ai_job_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_followups_job_fk') then
    alter table public.projects
      add constraint projects_followups_job_fk foreign key (followups_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (followups_job_id);
  end if;
end;
$$;

-- One strategy row per job: applying the same result twice (two tabs, a retry) cannot create two drafts.
create unique index if not exists strategies_ai_job_unique on public.strategies (ai_job_id) where ai_job_id is not null;
-- The latest job of a kind for a project (resume polling after a reload).
create index if not exists ai_jobs_project_kind_idx on public.ai_jobs (project_id, kind, created_at desc);
