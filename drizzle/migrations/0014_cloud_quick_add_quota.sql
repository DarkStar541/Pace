begin;

create table if not exists public.cloud_quick_add_usage (
  bucket text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  utc_day date not null,
  requests integer not null check (requests > 0)
);
alter table public.cloud_quick_add_usage enable row level security;
revoke all on public.cloud_quick_add_usage from public, anon, authenticated;

create or replace function public.pace_consume_cloud_quick_add_quota(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
  allowed boolean;
begin
  insert into public.cloud_quick_add_usage as usage (bucket, user_id, utc_day, requests)
    values ('workspace', null, today, 1)
    on conflict (bucket) do update
      set utc_day = excluded.utc_day,
          requests = case when usage.utc_day = excluded.utc_day then usage.requests + 1 else 1 end
      where usage.utc_day < excluded.utc_day
         or (usage.utc_day = excluded.utc_day and usage.requests < 60)
    returning true into allowed;
  if not found then return false; end if;

  insert into public.cloud_quick_add_usage as usage (bucket, user_id, utc_day, requests)
    values (p_user_id::text, p_user_id, today, 1)
    on conflict (bucket) do update
      set utc_day = excluded.utc_day,
          requests = case when usage.utc_day = excluded.utc_day then usage.requests + 1 else 1 end
      where usage.utc_day < excluded.utc_day
         or (usage.utc_day = excluded.utc_day and usage.requests < 10)
    returning true into allowed;
  if not found then
    update public.cloud_quick_add_usage set requests = requests - 1 where bucket = 'workspace';
    return false;
  end if;
  return allowed;
end;
$$;
revoke all on function public.pace_consume_cloud_quick_add_quota(uuid) from public, anon, authenticated;
grant execute on function public.pace_consume_cloud_quick_add_quota(uuid) to service_role;

commit;
