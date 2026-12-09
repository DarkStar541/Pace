begin;

create table if not exists public.canvas_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  origin text not null,
  encrypted_token text,
  snapshot jsonb not null,
  fetched_at timestamptz not null,
  attempted_at timestamptz not null default now(),
  next_refresh_at timestamptz not null,
  lease_id uuid,
  lease_until timestamptz,
  state text not null default 'connected' check (state in ('connected', 'retrying', 'reconnect'))
);
alter table public.canvas_connections enable row level security;
revoke all on public.canvas_connections from public, anon, authenticated;
grant select, insert, update, delete on public.canvas_connections to service_role;
create index if not exists canvas_connections_refresh_idx
  on public.canvas_connections(next_refresh_at) where encrypted_token is not null;

-- A lease prevents overlapping invocations. Reconnect and disconnect invalidate outstanding leases.
create or replace function public.pace_claim_canvas_refresh(p_origin text, p_user_id uuid default null)
returns table(user_id uuid, encrypted_token text, lease_id uuid)
language sql security invoker set search_path = '' as $$
  with pending as (
    select c.user_id
    from public.canvas_connections c
    where c.origin = p_origin
      and c.encrypted_token is not null
      and (c.lease_until is null or c.lease_until <= statement_timestamp())
      and case when p_user_id is null then c.next_refresh_at <= statement_timestamp()
               else c.user_id = p_user_id and c.attempted_at <= statement_timestamp() - interval '5 minutes'
               end
    order by c.next_refresh_at, c.user_id
    limit 4
    for update skip locked
  )
  update public.canvas_connections c
  set attempted_at = statement_timestamp(), lease_id = gen_random_uuid(), lease_until = statement_timestamp() + interval '3 minutes'
  from pending
  where c.user_id = pending.user_id
  returning c.user_id, c.encrypted_token, c.lease_id;
$$;
revoke all on function public.pace_claim_canvas_refresh(text,uuid) from public, anon, authenticated;
grant execute on function public.pace_claim_canvas_refresh(text,uuid) to service_role;

commit;
