create schema if not exists pace_private;
revoke all on schema pace_private from public, anon, authenticated;

create table if not exists pace_private.canvas_job_tickets (
  id uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '5 minutes'
);
revoke all on pace_private.canvas_job_tickets from public, anon, authenticated;

create or replace function public.pace_consume_canvas_job(p_ticket uuid)
returns boolean
language sql volatile security definer set search_path = '' as $$
  with consumed as (
    delete from pace_private.canvas_job_tickets
    where id = p_ticket and expires_at > now()
    returning id
  )
  select exists (select 1 from consumed);
$$;

revoke all on function public.pace_consume_canvas_job(uuid) from public, anon, authenticated;
grant execute on function public.pace_consume_canvas_job(uuid) to service_role;
