begin;

create table if not exists public.feedback_submissions (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('feature', 'improvement', 'bug', 'general')),
  title text not null check (char_length(title) between 1 and 120 and title ~ '[^[:space:]]'),
  description text not null check (char_length(description) between 1 and 4000 and description ~ '[^[:space:]]'),
  created_at timestamptz not null default statement_timestamp()
);
alter table public.feedback_submissions enable row level security;
revoke all on public.feedback_submissions from public, anon, authenticated;
grant select on public.feedback_submissions to service_role;

create or replace function public.pace_submit_feedback(
  p_submission_id uuid, p_category text, p_title text, p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  stored_id uuid;
  clean_title text := regexp_replace(p_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  clean_description text := regexp_replace(p_description, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if sender is null then
    raise exception 'Sign in before sending feedback.' using errcode = '42501';
  end if;

  insert into public.feedback_submissions (id, user_id, category, title, description)
    values (p_submission_id, sender, p_category, clean_title, clean_description)
    on conflict (id) do nothing
    returning id into stored_id;

  if stored_id is null then
    select id into stored_id from public.feedback_submissions
      where id = p_submission_id and user_id = sender and category = p_category
        and title = clean_title and description = clean_description;
  end if;
  if stored_id is null then
    raise exception 'This feedback submission could not be confirmed.' using errcode = '22023';
  end if;
  return stored_id;
end;
$$;
revoke all on function public.pace_submit_feedback(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.pace_submit_feedback(uuid,text,text,text) to authenticated;

commit;
