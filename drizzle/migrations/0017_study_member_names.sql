create or replace function public.pace_study_member_names(p_space uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select members.user_id, nullif(btrim(profiles.display_name), '')
  from public.study_space_members as members
  left join public.profiles on profiles.id = members.user_id
  where members.space_id = p_space
    and exists (
      select 1
      from public.study_spaces
      where id = p_space and owner_id = (select auth.uid())
    );
$$;

revoke all on function public.pace_study_member_names(uuid) from public, anon;
grant execute on function public.pace_study_member_names(uuid) to authenticated;
