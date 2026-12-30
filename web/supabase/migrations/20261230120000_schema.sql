-- Creator Brain, Phase 1 schema.
-- Every row carries user_id (the owner, auth.users.id). Child tables reference their parent with a composite
-- foreign key (parent_id, user_id) -> parent(id, user_id), so a child can only ever belong to its parent's owner.
-- Row Level Security is enabled in the next migration. See web/supabase/README.md.
-- Idempotent-friendly: safe to run again on a database that already has it.

-- ---------- helpers ----------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- The owner of a row never changes.
create or replace function public.keep_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------- projects: one social account or personal brand ----------
-- Creator profile, audience and objectives are 1:1 questionnaires with mostly optional free text, so they are JSONB
-- columns validated by the server (zod) instead of three extra tables.

create table if not exists public.projects (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 120),
  creator_name     text not null default '' check (char_length(creator_name) <= 120),
  platform         text not null default 'instagram'
                     check (platform in ('instagram', 'tiktok', 'youtube', 'facebook', 'linkedin')),
  account_url      text not null default '' check (char_length(account_url) <= 300),
  followers        integer check (followers is null or followers between 0 and 1000000000),
  country          text not null default '' check (char_length(country) <= 80),
  primary_language text not null default '' check (char_length(primary_language) <= 80),
  account_status   text not null default 'new' check (account_status in ('new', 'growing', 'established')),
  lang             text not null default 'ro' check (lang in ('ro', 'en')),
  profile          jsonb not null default '{}'::jsonb check (jsonb_typeof(profile) = 'object'),
  audience         jsonb not null default '{}'::jsonb check (jsonb_typeof(audience) = 'object'),
  objectives       jsonb not null default '{}'::jsonb check (jsonb_typeof(objectives) = 'object'),
  extra            text not null default '' check (char_length(extra) <= 8000),
  followups        jsonb not null default '[]'::jsonb check (jsonb_typeof(followups) = 'array'),
  onboarding_step  smallint not null default 1 check (onboarding_step between 1 and 6),
  onboarded        boolean not null default false,
  default_look_id  uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)
);
create index if not exists projects_user_idx on public.projects (user_id, updated_at desc);

-- ---------- strategies: every draft and approved version of a project's creator strategy ----------
-- status: one 'draft' at most and one 'approved' at most per project; earlier approved versions become 'archived'.

create table if not exists public.strategies (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  project_id  uuid not null,
  version     integer not null check (version >= 1),
  status      text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  sections    jsonb not null default '{}'::jsonb check (jsonb_typeof(sections) = 'object'),
  lang        text not null default 'ro' check (lang in ('ro', 'en')),
  source      text not null default 'ai' check (source in ('ai', 'mock', 'edited')),
  model       text,
  approved_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  unique (project_id, version),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create unique index if not exists strategies_one_draft on public.strategies (project_id) where status = 'draft';
create unique index if not exists strategies_one_approved on public.strategies (project_id) where status = 'approved';
create index if not exists strategies_user_idx on public.strategies (user_id);

-- ---------- looks: saved design systems (called "Looks" in the UI) ----------
-- Starter templates live in code; a look records which template and building blocks it came from (parts) and the
-- full resolved style (fonts, weights, sizes, colours, highlight, text background, shadow, position, margins, ...).

create table if not exists public.looks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  project_id  uuid not null,
  name        text not null check (char_length(name) between 1 and 80),
  category    text not null default '' check (char_length(category) <= 40),
  template_id text check (template_id is null or char_length(template_id) <= 60),
  parts       jsonb not null default '{}'::jsonb check (jsonb_typeof(parts) = 'object'),
  style       jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index if not exists looks_project_idx on public.looks (project_id);
create index if not exists looks_user_idx on public.looks (user_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'projects_default_look_fk') then
    alter table public.projects
      add constraint projects_default_look_fk foreign key (default_look_id, user_id)
      references public.looks (id, user_id) on delete set null (default_look_id);
  end if;
end;
$$;

-- ---------- content_projects: one post (format, story, angles, chosen angle, look, status) ----------

create table if not exists public.content_projects (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  project_id    uuid not null,
  title         text not null default '' check (char_length(title) <= 160),
  format        text not null default 'ig-carousel'
                  check (format in ('ig-post', 'ig-carousel', 'ig-story', 'ig-reel', 'tiktok', 'yt-short')),
  status        text not null default 'draft' check (status in ('draft', 'ready', 'exported')),
  story         jsonb not null default '{}'::jsonb check (jsonb_typeof(story) = 'object'),
  angles        jsonb not null default '[]'::jsonb check (jsonb_typeof(angles) = 'array'),
  chosen_angle  jsonb check (chosen_angle is null or jsonb_typeof(chosen_angle) = 'object'),
  look_id       uuid,
  hashtags      text not null default '' check (char_length(hashtags) <= 1000),
  keywords      text not null default '' check (char_length(keywords) <= 1000),
  lang          text not null default 'ro' check (lang in ('ro', 'en')),
  generated_at  timestamptz,
  exported_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  foreign key (look_id, user_id) references public.looks (id, user_id) on delete set null (look_id)
);
create index if not exists content_projects_project_idx on public.content_projects (project_id, updated_at desc);
create index if not exists content_projects_user_idx on public.content_projects (user_id);

-- ---------- media_assets: original uploads (never modified), stored in the private "media" bucket ----------
-- storage_path is "<user_id>/<project_id>/<content_project_id>/<uuid>.<ext>"; the check pins the owner prefix.

create table if not exists public.media_assets (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid(),
  content_project_id uuid not null,
  storage_path       text not null unique check (char_length(storage_path) <= 400),
  kind               text not null default 'image' check (kind in ('image', 'video')),
  mime_type          text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'video/mp4', 'video/quicktime')),
  byte_size          bigint not null check (byte_size > 0),
  width              integer check (width is null or width > 0),
  height             integer check (height is null or height > 0),
  position           integer not null default 0 check (position >= 0),
  original_name      text not null default '' check (char_length(original_name) <= 255),
  analysis           jsonb check (analysis is null or jsonb_typeof(analysis) = 'object'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  constraint media_assets_path_owner check (split_part(storage_path, '/', 1) = user_id::text),
  foreign key (content_project_id, user_id) references public.content_projects (id, user_id) on delete cascade
);
create index if not exists media_assets_content_idx on public.media_assets (content_project_id, position);
create index if not exists media_assets_user_idx on public.media_assets (user_id);

-- ---------- generated content: slides, hooks, captions, CTAs ----------
-- Every generated row keeps the language it was written in (lang). selected: at most one per content project.

create table if not exists public.slides (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid(),
  content_project_id uuid not null,
  media_asset_id     uuid,
  position           integer not null default 0 check (position >= 0),
  role               text not null default 'development' check (role in ('hook', 'context', 'development', 'payoff', 'cta')),
  heading            text not null default '' check (char_length(heading) <= 600),
  body               text not null default '' check (char_length(body) <= 1200),
  style              jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object'),
  notes              jsonb not null default '[]'::jsonb check (jsonb_typeof(notes) = 'array'),
  lang               text not null default 'ro' check (lang in ('ro', 'en')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (content_project_id, user_id) references public.content_projects (id, user_id) on delete cascade,
  foreign key (media_asset_id, user_id) references public.media_assets (id, user_id) on delete set null (media_asset_id)
);
create index if not exists slides_content_idx on public.slides (content_project_id, position);
create index if not exists slides_user_idx on public.slides (user_id);

create table if not exists public.hooks (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid(),
  content_project_id uuid not null,
  position           integer not null default 0 check (position >= 0),
  text               text not null check (char_length(text) between 1 and 400),
  type               text not null default '' check (char_length(type) <= 40),
  why                text not null default '' check (char_length(why) <= 600),
  selected           boolean not null default false,
  lang               text not null default 'ro' check (lang in ('ro', 'en')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (content_project_id, user_id) references public.content_projects (id, user_id) on delete cascade
);
create unique index if not exists hooks_one_selected on public.hooks (content_project_id) where selected;
create index if not exists hooks_user_idx on public.hooks (user_id);

create table if not exists public.captions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid(),
  content_project_id uuid not null,
  position           integer not null default 0 check (position >= 0),
  kind               text not null check (kind in ('short', 'story', 'community')),
  text               text not null check (char_length(text) between 1 and 2200),
  selected           boolean not null default false,
  lang               text not null default 'ro' check (lang in ('ro', 'en')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (content_project_id, user_id) references public.content_projects (id, user_id) on delete cascade
);
create unique index if not exists captions_one_selected on public.captions (content_project_id) where selected;
create index if not exists captions_user_idx on public.captions (user_id);

create table if not exists public.ctas (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid(),
  content_project_id uuid not null,
  position           integer not null default 0 check (position >= 0),
  type               text not null check (type in ('question', 'share', 'save', 'friend', 'follow')),
  text               text not null check (char_length(text) between 1 and 400),
  selected           boolean not null default false,
  lang               text not null default 'ro' check (lang in ('ro', 'en')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (content_project_id, user_id) references public.content_projects (id, user_id) on delete cascade
);
create unique index if not exists ctas_one_selected on public.ctas (content_project_id) where selected;
create index if not exists ctas_user_idx on public.ctas (user_id);

-- ---------- triggers ----------

do $$
declare
  t text;
begin
  foreach t in array array['projects', 'strategies', 'looks', 'content_projects', 'media_assets', 'slides', 'hooks', 'captions', 'ctas']
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('drop trigger if exists keep_owner on public.%I', t);
    execute format('create trigger keep_owner before update on public.%I for each row execute function public.keep_owner()', t);
  end loop;
end;
$$;

-- ---------- approve a strategy version atomically ----------
-- Archives the project's current approved version and approves this one in one transaction.
-- SECURITY INVOKER: runs with the caller's rights, so RLS applies to every statement inside.

create or replace function public.approve_strategy(p_strategy_id uuid)
returns public.strategies
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.strategies;
begin
  select * into s from public.strategies where id = p_strategy_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'strategy not found' using errcode = 'P0002';
  end if;
  update public.strategies set status = 'archived'
    where project_id = s.project_id and status = 'approved' and id <> s.id;
  update public.strategies set status = 'approved', approved_at = now()
    where id = s.id
    returning * into s;
  return s;
end;
$$;
