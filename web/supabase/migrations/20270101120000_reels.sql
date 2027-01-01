-- Part 3: the Reel Content Generator. Safe to run again.
--   1. reels: one reel idea inside a project (topic, what happens in the video, audience, tone, goal, language). It
--      needs no onboarding, strategy, look or photo.
--   2. reel_items: the generated hooks and descriptions of a reel, one row each, so every item can be edited, saved
--      (starred), copied and regenerated on its own, and two autosaves on different items never overwrite each other.
--      At most 30 items of each kind per reel.
--   3. ai_jobs: kinds `reel_hooks` and `reel_descriptions`, with `reel_id` (the reel) and, to regenerate a single item,
--      `reel_item_id`. Users still insert only ids, kind and language: a reel job must name a reel of the job's
--      project, and a target item of that reel and of the job's kind. The worker reads everything else from the
--      owner's rows.
--   4. apply_reel_job(reel, job): SECURITY INVOKER, reads the finished job's result itself. A batch job appends new
--      items (skipping texts the reel already has, up to the cap); an item job replaces that item's text. Idempotent,
--      and an older job never overwrites a newer one.

-- ---------- 1. reels ----------

create table if not exists public.reels (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid(),
  project_id          uuid not null,
  topic               text not null check (char_length(topic) between 1 and 300),
  video_notes         text not null default '' check (char_length(video_notes) <= 2000),
  audience            text not null default '' check (char_length(audience) <= 1000),
  tones               text[] not null default '{}'::text[]
                        check (cardinality(tones) <= 6 and tones <@ array['funny', 'educational', 'inspirational', 'emotional', 'direct', 'relaxed']::text[]),
  tone_note           text not null default '' check (char_length(tone_note) <= 300),
  goal                text not null default 'none' check (goal in ('none', 'follow', 'save', 'comment', 'link', 'buy')),
  lang                text not null default 'ro' check (lang in ('ro', 'en')),
  status              text not null default 'draft' check (status in ('draft', 'ready')),
  -- The latest batch job of each kind whose items were added (applied once; older jobs are skipped).
  hooks_job_id        uuid,
  descriptions_job_id uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index if not exists reels_project_idx on public.reels (project_id, created_at desc);
create index if not exists reels_user_idx on public.reels (user_id);

-- ---------- 2. reel_items ----------

create table if not exists public.reel_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid(),
  reel_id    uuid not null,
  kind       text not null check (kind in ('hook', 'description')),
  position   integer not null default 0 check (position >= 0),
  -- Hook: the on-screen text. Description: the caption.
  text       text not null check (char_length(text) between 1 and 2200),
  -- Hooks only: an optional line to say out loud, and the hook type.
  spoken     text not null default '' check (char_length(spoken) <= 400),
  type       text not null default '' check (char_length(type) <= 40),
  -- Descriptions only: the call to action and the hashtags ("#a #b").
  cta        text not null default '' check (char_length(cta) <= 300),
  hashtags   text not null default '' check (char_length(hashtags) <= 600),
  saved      boolean not null default false,
  source     text not null default 'ai' check (source in ('ai', 'edited')),
  -- The job whose text this is (the batch that created it, or the latest regeneration).
  ai_job_id  uuid,
  lang       text not null default 'ro' check (lang in ('ro', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint reel_items_shape check (
    (kind = 'hook' and char_length(text) <= 300 and cta = '' and hashtags = '')
    or (kind = 'description' and spoken = '' and type = '')
  ),
  foreign key (reel_id, user_id) references public.reels (id, user_id) on delete cascade
);
create index if not exists reel_items_reel_idx on public.reel_items (reel_id, kind, position);
create index if not exists reel_items_user_idx on public.reel_items (user_id);

-- ---------- 3. ai_jobs for reels ----------

alter table public.ai_jobs add column if not exists reel_id uuid;
alter table public.ai_jobs add column if not exists reel_item_id uuid;

alter table public.ai_jobs drop constraint if exists ai_jobs_kind_check;
alter table public.ai_jobs add constraint ai_jobs_kind_check
  check (kind in ('strategy', 'followups', 'image_analysis', 'angles', 'generate', 'reel_hooks', 'reel_descriptions'));

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ai_jobs_reel_fk') then
    alter table public.ai_jobs add constraint ai_jobs_reel_fk foreign key (reel_id, user_id)
      references public.reels (id, user_id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ai_jobs_reel_item_fk') then
    alter table public.ai_jobs add constraint ai_jobs_reel_item_fk foreign key (reel_item_id, user_id)
      references public.reel_items (id, user_id) on delete cascade;
  end if;
  -- A reel job always names its reel; only reel jobs name a reel or an item.
  if not exists (select 1 from pg_constraint where conname = 'ai_jobs_reel_shape') then
    alter table public.ai_jobs add constraint ai_jobs_reel_shape check (
      (kind in ('reel_hooks', 'reel_descriptions')) = (reel_id is not null)
      and (reel_item_id is null or reel_id is not null)
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reels_hooks_job_fk') then
    alter table public.reels add constraint reels_hooks_job_fk foreign key (hooks_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (hooks_job_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reels_descriptions_job_fk') then
    alter table public.reels add constraint reels_descriptions_job_fk foreign key (descriptions_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (descriptions_job_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reel_items_job_fk') then
    alter table public.reel_items add constraint reel_items_job_fk foreign key (ai_job_id, user_id)
      references public.ai_jobs (id, user_id) on delete set null (ai_job_id);
  end if;
end;
$$;

-- The latest job of a kind for a reel (resume showing its state after a reload).
create index if not exists ai_jobs_reel_kind_idx on public.ai_jobs (reel_id, kind, created_at desc) where reel_id is not null;

revoke insert on table public.ai_jobs from authenticated;
grant insert (project_id, content_project_id, reel_id, reel_item_id, kind, lang) on table public.ai_jobs to authenticated;

drop policy if exists owner_insert on public.ai_jobs;
create policy owner_insert on public.ai_jobs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'queued' and result is null and attempts = 0 and input = '{}'::jsonb
    and (
      (kind in ('strategy', 'followups') and content_project_id is null and reel_id is null and reel_item_id is null)
      or (kind in ('image_analysis', 'angles', 'generate') and reel_id is null and reel_item_id is null
          and content_project_id is not null and exists (
            select 1 from public.content_projects c
             where c.id = ai_jobs.content_project_id and c.project_id = ai_jobs.project_id and c.user_id = (select auth.uid())))
      or (kind in ('reel_hooks', 'reel_descriptions') and content_project_id is null and reel_id is not null
          and exists (
            select 1 from public.reels r
             where r.id = ai_jobs.reel_id and r.project_id = ai_jobs.project_id and r.user_id = (select auth.uid()))
          and (reel_item_id is null or exists (
            select 1 from public.reel_items i
             where i.id = ai_jobs.reel_item_id and i.reel_id = ai_jobs.reel_id and i.user_id = (select auth.uid())
               and i.kind = case ai_jobs.kind when 'reel_hooks' then 'hook' else 'description' end)))
    )
  );

-- ---------- RLS, owner and updated_at triggers ----------

do $$
declare
  t text;
begin
  foreach t in array array['reels', 'reel_items']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke all on table public.%I from public', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);

    execute format('drop policy if exists owner_select on public.%I', t);
    execute format('create policy owner_select on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists owner_insert on public.%I', t);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists owner_update on public.%I', t);
    execute format('create policy owner_update on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists owner_delete on public.%I', t);
    execute format('create policy owner_delete on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);

    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('drop trigger if exists keep_owner on public.%I', t);
    execute format('create trigger keep_owner before update on public.%I for each row execute function public.keep_owner()', t);
  end loop;
end;
$$;

-- A reel stays in its project, and an item stays in its reel and keeps its kind (the job policy and the caps rely on it).
create or replace function public.reels_keep_parent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Separate branches: a record has only its own table's fields.
  if tg_table_name = 'reels' then
    if new.project_id is distinct from old.project_id then
      raise exception 'a reel cannot move to another project' using errcode = '23514';
    end if;
  else
    if new.reel_id is distinct from old.reel_id or new.kind is distinct from old.kind then
      raise exception 'a reel item cannot move to another reel or change kind' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists keep_parent on public.reels;
create trigger keep_parent before update of project_id on public.reels for each row execute function public.reels_keep_parent();
drop trigger if exists keep_parent on public.reel_items;
create trigger keep_parent before update of reel_id, kind on public.reel_items for each row execute function public.reels_keep_parent();

-- ---------- caps ----------

-- At most 300 reels per project and 30 items of each kind per reel. The parent row is locked so two inserts at the
-- same moment cannot both pass the count.
create or replace function public.reels_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_table_name = 'reels' then
    perform 1 from public.projects where id = new.project_id for update;
    if (select count(*) from public.reels where project_id = new.project_id) >= 300 then
      raise exception 'too many reels in this project' using errcode = '53400';
    end if;
  else
    perform 1 from public.reels where id = new.reel_id for update;
    if (select count(*) from public.reel_items where reel_id = new.reel_id and kind = new.kind) >= 30 then
      raise exception 'too many items in this reel' using errcode = '53400';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists reels_limit on public.reels;
create trigger reels_limit before insert on public.reels for each row execute function public.reels_limit();
drop trigger if exists reels_limit on public.reel_items;
create trigger reels_limit before insert on public.reel_items for each row execute function public.reels_limit();

-- ---------- 4. apply a finished reel job ----------
-- Returns the reel. Reads the result from ai_jobs (written only by the worker), so the caller cannot inject content.
-- Batch job (no reel_item_id): appends its hooks or descriptions after the existing ones, skipping a text the reel
--   already has (case and spacing ignored) and stopping at 30 per kind. Applied once: the reel remembers the latest
--   batch job of each kind, and an older batch than that one is skipped.
-- Item job (reel_item_id): replaces that item's text with the first result; skipped when the item already holds this
--   job's text or a newer job's.

create or replace function public.apply_reel_job(p_reel_id uuid, p_job_id uuid)
returns public.reels
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.reels;
  j public.ai_jobs;
  cur public.ai_jobs;
  it public.reel_items;
  ik text;
  arr jsonb;
  e jsonb;
  l text;
  t text;
  pos integer;
  room integer;
  cur_id uuid;
begin
  select * into r from public.reels where id = p_reel_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'reel not found' using errcode = 'P0002';
  end if;
  select * into j from public.ai_jobs
   where id = p_job_id and user_id = auth.uid() and reel_id = r.id and kind in ('reel_hooks', 'reel_descriptions') and status = 'done';
  if not found then
    raise exception 'job not found' using errcode = 'P0002';
  end if;

  ik := case j.kind when 'reel_hooks' then 'hook' else 'description' end;
  arr := j.result -> 'data' -> (case ik when 'hook' then 'hooks' else 'descriptions' end);
  l := coalesce(j.result ->> 'lang', j.lang);
  if l not in ('ro', 'en') then l := j.lang; end if;
  if arr is null or jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) = 0 then
    raise exception 'invalid reel result' using errcode = '22023';
  end if;

  if j.reel_item_id is not null then
    select * into it from public.reel_items where id = j.reel_item_id and reel_id = r.id and kind = ik for update;
    if not found then
      raise exception 'item not found' using errcode = 'P0002';
    end if;
    if it.ai_job_id = j.id then
      return r;
    end if;
    if it.ai_job_id is not null then
      select * into cur from public.ai_jobs where id = it.ai_job_id;
      if found and cur.created_at > j.created_at then
        return r;
      end if;
    end if;
    e := arr -> 0;
    t := btrim(coalesce(e ->> 'text', ''));
    if t = '' then
      raise exception 'invalid reel result' using errcode = '22023';
    end if;
    update public.reel_items
       set text = left(t, case ik when 'hook' then 300 else 2200 end),
           spoken = case ik when 'hook' then left(btrim(coalesce(e ->> 'spoken', '')), 400) else '' end,
           type = case ik when 'hook' then left(coalesce(e ->> 'type', ''), 40) else '' end,
           cta = case ik when 'description' then left(btrim(coalesce(e ->> 'cta', '')), 300) else '' end,
           hashtags = case when ik = 'description' and jsonb_typeof(e -> 'hashtags') = 'array'
                           then left(coalesce((select string_agg(value, ' ') from jsonb_array_elements_text(e -> 'hashtags')), ''), 600) else '' end,
           source = 'ai', ai_job_id = j.id, lang = l
     where id = it.id;
    return r;
  end if;

  cur_id := case ik when 'hook' then r.hooks_job_id else r.descriptions_job_id end;
  if cur_id = j.id then
    return r;
  end if;
  if cur_id is not null then
    select * into cur from public.ai_jobs where id = cur_id;
    if found and cur.created_at > j.created_at then
      return r;
    end if;
  end if;

  select coalesce(max(position) + 1, 0), 30 - count(*) into pos, room from public.reel_items where reel_id = r.id and kind = ik;
  for e in select value from jsonb_array_elements(arr) loop
    exit when room <= 0;
    t := btrim(coalesce(e ->> 'text', ''));
    continue when t = '';
    t := left(t, case ik when 'hook' then 300 else 2200 end);
    continue when exists (
      select 1 from public.reel_items x
       where x.reel_id = r.id and x.kind = ik
         and lower(regexp_replace(btrim(x.text), '\s+', ' ', 'g')) = lower(regexp_replace(t, '\s+', ' ', 'g')));
    insert into public.reel_items (user_id, reel_id, kind, position, text, spoken, type, cta, hashtags, source, ai_job_id, lang)
    values (
      r.user_id, r.id, ik, pos, t,
      case ik when 'hook' then left(btrim(coalesce(e ->> 'spoken', '')), 400) else '' end,
      case ik when 'hook' then left(coalesce(e ->> 'type', ''), 40) else '' end,
      case ik when 'description' then left(btrim(coalesce(e ->> 'cta', '')), 300) else '' end,
      case when ik = 'description' and jsonb_typeof(e -> 'hashtags') = 'array'
           then left(coalesce((select string_agg(value, ' ') from jsonb_array_elements_text(e -> 'hashtags')), ''), 600) else '' end,
      'ai', j.id, l);
    pos := pos + 1;
    room := room - 1;
  end loop;

  update public.reels
     set hooks_job_id = case ik when 'hook' then j.id else hooks_job_id end,
         descriptions_job_id = case ik when 'description' then j.id else descriptions_job_id end,
         status = 'ready'
   where id = r.id
   returning * into r;
  return r;
end;
$$;

-- Trigger functions are not callable through the API; apply_reel_job is, for signed-in owners only.
revoke all on function public.reels_keep_parent() from public, anon, authenticated;
revoke all on function public.reels_limit() from public, anon, authenticated;
revoke all on function public.apply_reel_job(uuid, uuid) from public, anon;
grant execute on function public.apply_reel_job(uuid, uuid) to authenticated;
