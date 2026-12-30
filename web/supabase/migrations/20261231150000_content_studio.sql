-- Step 4: Content Studio up to generated content. Safe to run again.
--   1. Which AI job each part of a post came from (image analysis, angles, generated content), so a finished job is
--      applied once and an older job never overwrites a newer one. Composite foreign keys (job_id, user_id) ->
--      ai_jobs (id, user_id): a post can only point at a job of its own owner. Deleting a job clears the link.
--   2. media_assets.preview_path: a small JPEG the browser makes from the photo (orientation applied, long side at
--      most 1600 px). The AI and the thumbnails use it; the original stays exactly as uploaded.
--   3. At most 10 media files per post (a carousel holds 10).
--   4. apply_generate_job(): puts a finished `generate` job's hooks, slides, captions and CTAs into the post in one
--      transaction. It reads the result from ai_jobs itself (written only by the worker), so the caller cannot
--      inject content, and it is SECURITY INVOKER, so RLS applies to every statement inside.

alter table public.content_projects add column if not exists analysis_job_id uuid;
alter table public.content_projects add column if not exists angles_job_id uuid;
alter table public.content_projects add column if not exists generate_job_id uuid;
alter table public.media_assets add column if not exists preview_path text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'content_projects_analysis_job_fk') then
    alter table public.content_projects
      add constraint content_projects_analysis_job_fk foreign key (analysis_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (analysis_job_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'content_projects_angles_job_fk') then
    alter table public.content_projects
      add constraint content_projects_angles_job_fk foreign key (angles_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (angles_job_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'content_projects_generate_job_fk') then
    alter table public.content_projects
      add constraint content_projects_generate_job_fk foreign key (generate_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (generate_job_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'media_assets_preview_owner') then
    alter table public.media_assets
      add constraint media_assets_preview_owner check (
        preview_path is null or (char_length(preview_path) <= 400 and split_part(preview_path, '/', 1) = user_id::text));
  end if;
end;
$$;

create unique index if not exists media_assets_preview_unique on public.media_assets (preview_path) where preview_path is not null;
-- The latest job of a kind for a post (resume showing its state after a reload).
create index if not exists ai_jobs_content_kind_idx on public.ai_jobs (content_project_id, kind, created_at desc) where content_project_id is not null;

-- ---------- at most 10 media files per post ----------

create or replace function public.media_assets_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Lock the post so two uploads at the same moment cannot both pass the count.
  perform 1 from public.content_projects where id = new.content_project_id for update;
  if (select count(*) from public.media_assets where content_project_id = new.content_project_id) >= 10 then
    raise exception 'too many media files in this post' using errcode = '53400';
  end if;
  return new;
end;
$$;

drop trigger if exists media_assets_limit on public.media_assets;
create trigger media_assets_limit before insert on public.media_assets for each row execute function public.media_assets_limit();

-- ---------- apply a finished generate job to its post ----------
-- Returns the post. A job that is already applied, or older than the one applied, changes nothing (idempotent:
-- two tabs or a retry cannot duplicate or roll back content). Slides must point at photos of this post.
-- Selected by default: the first hook, the "story" caption and the first CTA. Slide 1 shows the selected hook (its own
-- *highlight* marks are kept when the text is the same).

create or replace function public.apply_generate_job(p_content_id uuid, p_job_id uuid)
returns public.content_projects
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.content_projects;
  j public.ai_jobs;
  cur public.ai_jobs;
  d jsonb;
  l text;
  e jsonb;
  i integer;
  first_hook text;
begin
  select * into c from public.content_projects where id = p_content_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'content not found' using errcode = 'P0002';
  end if;
  select * into j from public.ai_jobs
   where id = p_job_id and user_id = auth.uid() and content_project_id = c.id and kind = 'generate' and status = 'done';
  if not found then
    raise exception 'job not found' using errcode = 'P0002';
  end if;
  if c.generate_job_id = j.id then
    return c;
  end if;
  if c.generate_job_id is not null then
    select * into cur from public.ai_jobs where id = c.generate_job_id;
    if found and cur.created_at > j.created_at then
      return c;
    end if;
  end if;

  d := j.result -> 'data';
  l := coalesce(j.result ->> 'lang', j.lang);
  if d is null or jsonb_typeof(d -> 'hooks') <> 'array' or jsonb_typeof(d -> 'slides') <> 'array'
     or jsonb_typeof(d -> 'captions') <> 'array' or jsonb_typeof(d -> 'ctas') <> 'array' then
    raise exception 'invalid generate result' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(d -> 'slides') s
     where not exists (select 1 from public.media_assets m where m.id = (s ->> 'mediaId')::uuid and m.content_project_id = c.id)
  ) then
    raise exception 'slide photo is not part of this post' using errcode = '23514';
  end if;

  delete from public.hooks where content_project_id = c.id;
  delete from public.slides where content_project_id = c.id;
  delete from public.captions where content_project_id = c.id;
  delete from public.ctas where content_project_id = c.id;

  i := 0;
  for e in select value from jsonb_array_elements(d -> 'hooks') loop
    insert into public.hooks (user_id, content_project_id, position, text, type, why, selected, lang)
    values (c.user_id, c.id, i, e ->> 'text', coalesce(e ->> 'type', ''), coalesce(e ->> 'why', ''), i = 0, l);
    if i = 0 then first_hook := e ->> 'text'; end if;
    i := i + 1;
  end loop;

  i := 0;
  for e in select value from jsonb_array_elements(d -> 'slides') loop
    insert into public.slides (user_id, content_project_id, media_asset_id, position, role, heading, body, lang)
    values (c.user_id, c.id, (e ->> 'mediaId')::uuid, i, e ->> 'role',
            case when i = 0 and e ->> 'role' = 'hook' and first_hook is not null and replace(coalesce(e ->> 'heading', ''), '*', '') <> first_hook
                 then first_hook else coalesce(e ->> 'heading', '') end,
            coalesce(e ->> 'body', ''), l);
    i := i + 1;
  end loop;

  i := 0;
  for e in select value from jsonb_array_elements(d -> 'captions') loop
    insert into public.captions (user_id, content_project_id, position, kind, text, selected, lang)
    values (c.user_id, c.id, i, e ->> 'kind', e ->> 'text', false, l);
    i := i + 1;
  end loop;
  update public.captions set selected = true
   where id = (select id from public.captions where content_project_id = c.id order by (kind = 'story') desc, position limit 1);

  i := 0;
  for e in select value from jsonb_array_elements(d -> 'ctas') loop
    insert into public.ctas (user_id, content_project_id, position, type, text, selected, lang)
    values (c.user_id, c.id, i, e ->> 'type', e ->> 'text', i = 0, l);
    i := i + 1;
  end loop;

  update public.content_projects
     set generate_job_id = j.id,
         generated_at = now(),
         status = case when status = 'exported' then 'exported' else 'ready' end,
         lang = l,
         hashtags = left(coalesce((select string_agg(value, ' ') from jsonb_array_elements_text(coalesce(d -> 'hashtags', '[]'::jsonb))), ''), 1000),
         keywords = left(coalesce((select string_agg(value, ', ') from jsonb_array_elements_text(coalesce(d -> 'keywords', '[]'::jsonb))), ''), 1000)
   where id = c.id
   returning * into c;
  return c;
end;
$$;

-- Trigger functions are not callable through the API; apply_generate_job is, for signed-in owners only.
revoke all on function public.media_assets_limit() from public, anon, authenticated;
revoke all on function public.apply_generate_job(uuid, uuid) from public, anon;
grant execute on function public.apply_generate_job(uuid, uuid) to authenticated;
