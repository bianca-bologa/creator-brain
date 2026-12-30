-- Row Level Security for every Creator Brain table.
-- Rule: a signed-in user (role "authenticated") can read and write only rows whose user_id is their own auth.uid().
-- Child rows cannot point at another user's parent: the composite foreign keys (parent_id, user_id) in the schema
-- migration make that impossible, so "same owner as the parent" holds without per-row parent lookups.
-- The "anon" role (requests without a session) gets no table privileges at all.
-- `(select auth.uid())` is evaluated once per statement instead of once per row (Supabase performance guidance).

do $$
declare
  t text;
begin
  foreach t in array array['projects', 'strategies', 'looks', 'content_projects', 'media_assets', 'slides', 'hooks', 'captions', 'ctas']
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
  end loop;
end;
$$;

-- Helper functions are not callable through the API.
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.keep_owner() from public, anon, authenticated;
revoke all on function public.approve_strategy(uuid) from public, anon;
grant execute on function public.approve_strategy(uuid) to authenticated;
