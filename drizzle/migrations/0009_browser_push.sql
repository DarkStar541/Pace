create table public.browser_push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null check (char_length(endpoint) between 1 and 2048 and endpoint ~ '^https://'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_key text not null check (auth_key ~ '^[A-Za-z0-9_-]{22}$'),
  last_sent date,
  primary key (user_id, endpoint)
);
alter table public.browser_push_subscriptions enable row level security;
revoke all on public.browser_push_subscriptions from public, anon, authenticated;
grant select(endpoint), insert(endpoint,p256dh,auth_key), delete on public.browser_push_subscriptions to authenticated;
grant all on public.browser_push_subscriptions to service_role;
create policy browser_push_own_read on public.browser_push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy browser_push_own_insert on public.browser_push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy browser_push_own_delete on public.browser_push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);

-- Claim at most one generic reminder per browser and profile-local day.
create function public.pace_claim_deadline_push(p_now timestamptz)
returns table (user_id uuid, endpoint text, p256dh text, auth_key text)
language sql security invoker set search_path = '' as $$
  with candidates as (
    select s.user_id, s.endpoint, local_day.day as sent_day
    from public.browser_push_subscriptions s
    join public.profiles p on p.id = s.user_id
    join pg_timezone_names zones on zones.name = p.timezone
    cross join lateral (select (p_now at time zone zones.name)::date as day,
        (p_now at time zone zones.name)::time as clock) local_day
    where local_day.clock >= time '08:00' and local_day.clock < time '23:00'
      and (s.last_sent is null or s.last_sent < local_day.day)
      and exists (
        select 1 from public.tasks t
        where t.user_id = s.user_id and t.status <> 'done'
          and t.due_at >= (local_day.day::timestamp at time zone zones.name)
          and t.due_at < ((local_day.day + 1)::timestamp at time zone zones.name)
      )
    order by s.last_sent nulls first, s.user_id, s.endpoint
    limit 100
    for update of s skip locked
  )
  update public.browser_push_subscriptions s set last_sent = c.sent_day
  from candidates c where c.user_id = s.user_id and c.endpoint = s.endpoint
  returning s.user_id, s.endpoint, s.p256dh, s.auth_key;
$$;
revoke all on function public.pace_claim_deadline_push(timestamptz) from public, anon, authenticated;
grant execute on function public.pace_claim_deadline_push(timestamptz) to service_role;
