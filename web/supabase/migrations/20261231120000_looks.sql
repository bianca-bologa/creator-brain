-- Step 3: Looks (saved design systems). The looks table and its owner-only RLS come from the first migrations;
-- this adds two rules the database enforces whatever the client does. Safe to run again.
--   1. At most 50 looks per project (a runaway client cannot fill the table). Error code 53400, like the AI queue.
--   2. A project's default look must belong to that project. The composite foreign key already makes it the same
--      owner's look; this also rules out a look of another project of the same owner.

create or replace function public.looks_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.looks where project_id = new.project_id) >= 50 then
    raise exception 'too many looks in this project' using errcode = '53400';
  end if;
  return new;
end;
$$;

drop trigger if exists looks_limit on public.looks;
create trigger looks_limit before insert on public.looks for each row execute function public.looks_limit();

create or replace function public.projects_default_look_check()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.default_look_id is not null and not exists (
    select 1 from public.looks where id = new.default_look_id and project_id = new.id
  ) then
    raise exception 'default look must belong to the project' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists projects_default_look_check on public.projects;
create trigger projects_default_look_check before insert or update of default_look_id on public.projects
  for each row execute function public.projects_default_look_check();

-- Trigger functions are not callable through the API.
revoke all on function public.looks_limit() from public, anon, authenticated;
revoke all on function public.projects_default_look_check() from public, anon, authenticated;

-- Looks of a project, most recently changed first (the Looks page).
create index if not exists looks_project_updated_idx on public.looks (project_id, updated_at desc);
