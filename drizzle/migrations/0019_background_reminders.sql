begin;

-- Per-account reminder preferences for delivery while Pace is closed.
create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  digest_enabled boolean not null default true,
  digest_hour smallint not null default 7 check (digest_hour between 0 and 23),
  planned_enabled boolean not null default true,
  planned_hour smallint not null default 17 check (planned_hour between 0 and 23),
  due_enabled boolean not null default true,
  email_fallback boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from public, anon, authenticated;
grant select, insert, update on public.notification_settings to authenticated;
grant all on public.notification_settings to service_role;
create policy notification_settings_own_read on public.notification_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy notification_settings_own_insert on public.notification_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy notification_settings_own_update on public.notification_settings
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- One row per reminder actually delivered, per channel. The primary key is the
-- whole dedupe rule: a reminder can be claimed once, so a five-minute cron and
-- two overlapping runs can never notify twice.
create table if not exists public.notification_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),
  channel text not null check (channel in ('push', 'email')),
  kind text not null check (kind in ('digest', 'planned', 'due')),
  sent_at timestamptz not null default now(),
  primary key (user_id, dedupe_key, channel)
);
create index if not exists notification_log_sent_at on public.notification_log (sent_at);
alter table public.notification_log enable row level security;
revoke all on public.notification_log from public, anon, authenticated;
grant all on public.notification_log to service_role;

-- Claims one delivery slot. Returns true only for the caller that inserted it.
create or replace function public.pace_claim_reminder(
  p_user uuid, p_key text, p_channel text, p_kind text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_channel not in ('push', 'email') then
    raise exception 'Unknown reminder channel.' using errcode = '22023';
  end if;
  if p_kind not in ('digest', 'planned', 'due') then
    raise exception 'Unknown reminder kind.' using errcode = '22023';
  end if;

  insert into public.notification_log (user_id, dedupe_key, channel, kind)
    values (p_user, p_key, p_channel, p_kind)
    on conflict (user_id, dedupe_key, channel) do nothing;

  return found;
end;
$$;
revoke all on function public.pace_claim_reminder(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.pace_claim_reminder(uuid,text,text,text) to service_role;

-- Replaced by public.pace_claim_reminder + public.notification_log.
drop function if exists public.pace_claim_deadline_push(timestamptz);

commit;
