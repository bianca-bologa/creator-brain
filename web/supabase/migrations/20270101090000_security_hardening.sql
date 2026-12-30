-- Security hardening after review.
--   1. media_assets.storage_path and preview_path must be exactly the app's shape
--      "<user_id>/<project_id>/<content_project_id>/<id>.<ext>" (preview: "<id>.preview.jpg"), lower-case UUIDs, with
--      the owner, post and media ids equal to the row's own columns (CHECK) and the project id equal to the post's
--      project (trigger: a CHECK cannot look at another table). A post can no longer move to another project, so that
--      stays true. Before this, only the first segment was checked, so a row could hold "<me>/%2e%2e/<victim>/...".
--   2. ai_jobs: users can no longer write `input`. The worker builds every prompt from the job owner's rows (project,
--      approved strategy, post, media) and ignores `input`, so a job is just "run <kind> for <project> / <post>". The
--      insert policy also requires a post for the content kinds (and none for the others), and that the post belongs
--      to the job's project.
--   3. At most 200 AI jobs per user per 24 hours, on top of the 20 unfinished.
-- Safe to run again. Existing rows written by the app already have this shape; the constraints are added NOT VALID
-- and then validated, so a row that does not fit stops the migration instead of being silently kept.

-- ---------- 1. exact media paths ----------

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'media_assets_path_shape') then
    alter table public.media_assets add constraint media_assets_path_shape check (
      storage_path ~ ('^' || user_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' || content_project_id::text || '/' || id::text || '\.(jpg|png|webp|mp4|mov)$')
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'media_assets_preview_shape') then
    alter table public.media_assets add constraint media_assets_preview_shape check (
      preview_path is null or (
        preview_path ~ ('^' || user_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' || content_project_id::text || '/' || id::text || '\.preview\.jpg$')
        and split_part(preview_path, '/', 2) = split_part(storage_path, '/', 2))
    ) not valid;
  end if;
end;
$$;
alter table public.media_assets validate constraint media_assets_path_shape;
alter table public.media_assets validate constraint media_assets_preview_shape;

-- The second segment is the post's project. SECURITY INVOKER: an authenticated caller only sees their own posts, and
-- the composite foreign key already pins the post to the row's owner.
create or replace function public.media_assets_path_project()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  pid uuid;
begin
  select project_id into pid from public.content_projects where id = new.content_project_id and user_id = new.user_id;
  if pid is null or split_part(new.storage_path, '/', 2) <> pid::text then
    raise exception 'media path does not match the post''s project' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists media_assets_path_project on public.media_assets;
create trigger media_assets_path_project before insert or update of storage_path, preview_path, content_project_id, user_id
  on public.media_assets for each row execute function public.media_assets_path_project();

create or replace function public.content_projects_keep_project()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.project_id is distinct from old.project_id then
    raise exception 'a post cannot move to another project' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists keep_project on public.content_projects;
create trigger keep_project before update of project_id on public.content_projects
  for each row execute function public.content_projects_keep_project();

revoke all on function public.media_assets_path_project() from public, anon, authenticated;
revoke all on function public.content_projects_keep_project() from public, anon, authenticated;

-- ---------- 2. users enqueue ids only ----------

revoke insert on table public.ai_jobs from authenticated;
grant insert (project_id, content_project_id, kind, lang) on table public.ai_jobs to authenticated;

drop policy if exists owner_insert on public.ai_jobs;
create policy owner_insert on public.ai_jobs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'queued' and result is null and attempts = 0 and input = '{}'::jsonb
    and (
      (kind in ('strategy', 'followups') and content_project_id is null)
      or (kind in ('image_analysis', 'angles', 'generate') and content_project_id is not null and exists (
        select 1 from public.content_projects c
         where c.id = ai_jobs.content_project_id and c.project_id = ai_jobs.project_id and c.user_id = (select auth.uid())))
    )
  );

-- ---------- 3. queue limits ----------

create or replace function public.ai_jobs_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.ai_jobs where user_id = new.user_id and status in ('queued', 'running')) >= 20 then
    raise exception 'too many unfinished AI jobs' using errcode = '53400';
  end if;
  if (select count(*) from public.ai_jobs where user_id = new.user_id and created_at > now() - interval '24 hours') >= 200 then
    raise exception 'too many AI jobs today' using errcode = '53400';
  end if;
  return new;
end;
$$;
revoke all on function public.ai_jobs_limit() from public, anon, authenticated;
