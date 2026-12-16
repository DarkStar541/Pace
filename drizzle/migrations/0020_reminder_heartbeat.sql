begin;

-- One row per worker run, so the app can prove the clock is actually ticking
-- while nobody has Pace open. Without this, an unscheduled cron looks exactly
-- like a day with nothing due.
create table if not exists public.reminder_runs (
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  pushed int not null default 0 check (pushed >= 0),
  mailed int not null default 0 check (mailed >= 0),
  skipped int not null default 0 check (skipped >= 0),
  expired int not null default 0 check (expired >= 0),
  ok boolean not null default true
);
create index if not exists reminder_runs_ran_at on public.reminder_runs (ran_at desc);
alter table public.reminder_runs enable row level security;
revoke all on public.reminder_runs from public, anon, authenticated;
grant all on public.reminder_runs to service_role;
-- Table grants do not cover the sequence behind bigserial; the worker inserts rows.
grant usage on sequence public.reminder_runs_id_seq to service_role;

commit;
