-- Existing Lovable databases may already have these tables from manual setup.
create table if not exists public.study_spaces (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 100),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.study_space_members (
  space_id uuid not null references public.study_spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (space_id, user_id)
);
create index if not exists study_space_members_user on public.study_space_members(user_id, space_id);
create table if not exists public.study_space_invites (
  code uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.study_spaces(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);
create index if not exists study_space_invites_space on public.study_space_invites(space_id);
create table if not exists public.study_items (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.study_spaces(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null default auth.uid(),
  kind text not null check (kind in ('task', 'resource')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  due_date date,
  url text check (url is null or (char_length(url) <= 2000 and url ~* '^https?://')),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'task' and url is null) or (kind = 'resource' and due_date is null))
);
create index if not exists study_items_space on public.study_items(space_id, created_at);

alter table public.study_spaces enable row level security;
alter table public.study_space_members enable row level security;
alter table public.study_space_invites enable row level security;
alter table public.study_items enable row level security;
revoke all on public.study_spaces, public.study_space_members, public.study_space_invites, public.study_items from public, anon, authenticated;

create or replace function public.pace_is_space_member(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.study_space_members
    where space_id = p_space and user_id = (select auth.uid())
  );
$$;
revoke all on function public.pace_is_space_member(uuid) from public, anon;
grant execute on function public.pace_is_space_member(uuid) to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_spaces' and policyname = 'study_space_read') then
    create policy study_space_read on public.study_spaces for select to authenticated
      using (public.pace_is_space_member(id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_space_members' and policyname = 'study_member_read') then
    create policy study_member_read on public.study_space_members for select to authenticated
      using (public.pace_is_space_member(space_id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_items' and policyname = 'study_items_read') then
    create policy study_items_read on public.study_items for select to authenticated
      using (public.pace_is_space_member(space_id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_items' and policyname = 'study_items_create') then
    create policy study_items_create on public.study_items for insert to authenticated
      with check (author_id = (select auth.uid()) and public.pace_is_space_member(space_id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_items' and policyname = 'study_items_complete') then
    create policy study_items_complete on public.study_items for update to authenticated
      using (kind = 'task' and public.pace_is_space_member(space_id))
      with check (kind = 'task' and public.pace_is_space_member(space_id));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_items' and policyname = 'study_items_remove') then
    create policy study_items_remove on public.study_items for delete to authenticated
      using (public.pace_is_space_member(space_id) and
        (author_id = (select auth.uid()) or exists (
          select 1 from public.study_spaces where id = space_id and owner_id = (select auth.uid())
        )));
  end if;
end $$;
grant select on public.study_spaces, public.study_space_members, public.study_items to authenticated;
grant insert(space_id, kind, title, due_date, url), update(done), delete on public.study_items to authenticated;

create or replace function public.pace_create_space(p_title text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); created_id uuid;
begin
  if caller is null then raise exception 'Sign in first'; end if;
  insert into public.study_spaces (title, owner_id) values (trim(p_title), caller) returning id into created_id;
  insert into public.study_space_members (space_id, user_id) values (created_id, caller);
  return created_id;
end;
$$;

create or replace function public.pace_invite_to_space(p_space uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare invite uuid;
begin
  if not exists (select 1 from public.study_spaces where id = p_space and owner_id = auth.uid()) then
    raise exception 'Only the space owner can create invitations';
  end if;
  insert into public.study_space_invites (space_id) values (p_space) returning code into invite;
  return invite;
end;
$$;

create or replace function public.pace_join_space(p_code uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); joined_id uuid;
begin
  if caller is null then raise exception 'Sign in first'; end if;
  delete from public.study_space_invites where code = p_code and expires_at > now() returning space_id into joined_id;
  if joined_id is null then raise exception 'This invite is invalid or expired'; end if;
  insert into public.study_space_members (space_id, user_id) values (joined_id, caller) on conflict do nothing;
  return joined_id;
end;
$$;

create or replace function public.pace_revoke_space_invites(p_space uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.study_spaces where id = p_space and owner_id = auth.uid()) then
    raise exception 'Only the space owner can revoke invitations';
  end if;
  delete from public.study_space_invites where space_id = p_space;
end;
$$;

create or replace function public.pace_leave_space(p_space uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.study_spaces where id = p_space and owner_id = auth.uid()) then
    raise exception 'The owner cannot leave their own space';
  end if;
  delete from public.study_space_members where space_id = p_space and user_id = auth.uid();
end;
$$;

revoke all on function public.pace_create_space(text), public.pace_invite_to_space(uuid), public.pace_join_space(uuid), public.pace_revoke_space_invites(uuid), public.pace_leave_space(uuid) from public, anon;
grant execute on function public.pace_create_space(text), public.pace_invite_to_space(uuid), public.pace_join_space(uuid), public.pace_revoke_space_invites(uuid), public.pace_leave_space(uuid) to authenticated;

create or replace function public.pace_remove_space_member(p_space uuid, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_member = auth.uid() or not exists (select 1 from public.study_spaces where id = p_space and owner_id = auth.uid()) then
    raise exception 'Only the space owner can remove another member';
  end if;
  delete from public.study_space_members where space_id = p_space and user_id = p_member;
end;
$$;

create or replace function public.pace_edit_study_item(p_item uuid, p_title text, p_due date, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.study_items i set
    title = trim(p_title),
    due_date = case when i.kind = 'task' then p_due else null end,
    url = case when i.kind = 'resource' then p_url else null end
  where i.id = p_item and auth.uid() is not null and public.pace_is_space_member(i.space_id)
    and (i.author_id = auth.uid() or exists (select 1 from public.study_spaces where id = i.space_id and owner_id = auth.uid()));
  if not found then raise exception 'This shared item is unavailable'; end if;
end;
$$;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_spaces' and policyname = 'study_space_edit') then
    create policy study_space_edit on public.study_spaces for update to authenticated
      using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'study_spaces' and policyname = 'study_space_remove') then
    create policy study_space_remove on public.study_spaces for delete to authenticated
      using (owner_id = (select auth.uid()));
  end if;
end $$;
grant update(title), delete on public.study_spaces to authenticated;
revoke all on function public.pace_remove_space_member(uuid, uuid), public.pace_edit_study_item(uuid, text, date, text) from public, anon;
grant execute on function public.pace_remove_space_member(uuid, uuid), public.pace_edit_study_item(uuid, text, date, text) to authenticated;
