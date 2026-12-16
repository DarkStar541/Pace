create table public.library_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  course_id uuid references public.courses(id) on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text not null default '' check (char_length(notes) <= 10000),
  url text check (url is null or (char_length(url) <= 2000 and url ~* '^https?://')),
  created_at timestamptz not null default now()
);
create index library_entries_owner_course on public.library_entries(user_id, course_id, created_at desc);
create index library_entries_course on public.library_entries(course_id);
alter table public.library_entries enable row level security;
revoke all on public.library_entries from public, anon, authenticated;
grant select, delete, insert(course_id, title, notes, url), update(title, notes, url) on public.library_entries to authenticated;
create policy library_read on public.library_entries for select to authenticated using ((select auth.uid()) = user_id);
create policy library_insert on public.library_entries for insert to authenticated with check (
  (select auth.uid()) = user_id and (
    course_id is null or exists (select 1 from public.courses where id = course_id and user_id = (select auth.uid()))
  )
);
create policy library_update on public.library_entries for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy library_delete on public.library_entries for delete to authenticated using ((select auth.uid()) = user_id);

create table public.capture_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  text text not null check (char_length(trim(text)) between 1 and 1500),
  created_at timestamptz not null default now()
);
create index capture_inbox_owner_date on public.capture_inbox(user_id, created_at desc);
alter table public.capture_inbox enable row level security;
revoke all on public.capture_inbox from public, anon, authenticated;
grant select, delete, insert(text) on public.capture_inbox to authenticated;
create policy capture_read on public.capture_inbox for select to authenticated using ((select auth.uid()) = user_id);
create policy capture_insert on public.capture_inbox for insert to authenticated with check ((select auth.uid()) = user_id);
create policy capture_delete on public.capture_inbox for delete to authenticated using ((select auth.uid()) = user_id);
