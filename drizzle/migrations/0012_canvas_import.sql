begin;

alter table public.courses add column if not exists canvas_ref text;
alter table public.tasks add column if not exists canvas_ref text;
create unique index if not exists courses_user_canvas_ref_idx on public.courses(user_id, canvas_ref);
create unique index if not exists tasks_user_canvas_ref_idx on public.tasks(user_id, canvas_ref);

create table if not exists public.canvas_preview_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null
);
alter table public.canvas_preview_rate_limits enable row level security;
revoke all on public.canvas_preview_rate_limits from public, anon, authenticated;

create or replace function public.pace_consume_canvas_quota(p_user_id uuid)
returns boolean language sql security definer set search_path = '' as $$
  with taken as (
    insert into public.canvas_preview_rate_limits as limits (user_id, window_start, request_count)
    values (p_user_id, date_trunc('minute', statement_timestamp()), 1)
    on conflict (user_id) do update
      set window_start = excluded.window_start,
          request_count = case when limits.window_start = excluded.window_start
            then limits.request_count + 1 else 1 end
      where limits.window_start < excluded.window_start
         or (limits.window_start = excluded.window_start and limits.request_count < 12)
    returning user_id
  )
  select exists (select 1 from taken);
$$;
revoke all on function public.pace_consume_canvas_quota(uuid) from public, anon, authenticated;
grant execute on function public.pace_consume_canvas_quota(uuid) to service_role;

create or replace function public.pace_import_canvas_course(
  p_source text,
  p_course jsonb,
  p_assignments jsonb,
  p_existing_course uuid default null
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  course_ref text;
  course_key uuid;
  added integer;
begin
  if uid is null then
    raise exception 'Sign in to import from Canvas.' using errcode = '42501';
  end if;
  if p_source is null or char_length(p_source) > 120
      or p_source !~ '^([a-z0-9-]+\.)+[a-z]{2,}$'
      or jsonb_typeof(p_course) is distinct from 'object'
      or coalesce(p_course->>'id','') !~ '^[1-9][0-9]{0,19}$'
      or char_length(btrim(coalesce(p_course->>'name',''))) not between 1 and 120
      or char_length(coalesce(p_course->>'code','')) > 120
      or jsonb_typeof(p_assignments) is distinct from 'array'
      or pg_column_size(p_course) > 4096 or pg_column_size(p_assignments) > 500000 then
    raise exception 'Invalid Canvas preview.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_assignments) > 300 or exists (
    select 1 from jsonb_array_elements(p_assignments) as assignment(row_data)
    where jsonb_typeof(row_data) <> 'object'
       or coalesce(row_data->>'id','') !~ '^[1-9][0-9]{0,19}$'
       or char_length(btrim(coalesce(row_data->>'title',''))) not between 1 and 300
       or (row_data->>'dueAt' is not null and
           (row_data->>'dueAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{3})?Z$')
  ) then
    raise exception 'Invalid Canvas assignments.' using errcode = '22023';
  end if;

  course_ref := p_source || ':course:' || (p_course->>'id');
  if p_existing_course is not null then
    update public.courses
      set canvas_ref = course_ref
      where id = p_existing_course and user_id = uid
        and (canvas_ref is null or canvas_ref = course_ref)
      returning id into course_key;
    if course_key is null then
      raise exception 'Choose an available course in your workspace.' using errcode = '22023';
    end if;
  else
    insert into public.courses (user_id, name, code, canvas_ref)
      values (uid, btrim(p_course->>'name'), nullif(btrim(p_course->>'code'), ''), course_ref)
      on conflict (user_id, canvas_ref) do nothing
      returning id into course_key;
    if course_key is null then
      select id into strict course_key from public.courses where user_id = uid and canvas_ref = course_ref;
    end if;
  end if;

  insert into public.tasks (user_id, course_id, title, due_at, canvas_ref)
    select uid, course_key, btrim(row_data->>'title'), (row_data->>'dueAt')::timestamptz,
        p_source || ':assignment:' || (p_course->>'id') || ':' || (row_data->>'id')
    from jsonb_array_elements(p_assignments) as assignment(row_data)
    on conflict (user_id, canvas_ref) do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;
revoke all on function public.pace_import_canvas_course(text,jsonb,jsonb,uuid) from public, anon;
grant execute on function public.pace_import_canvas_course(text,jsonb,jsonb,uuid) to authenticated;

commit;
