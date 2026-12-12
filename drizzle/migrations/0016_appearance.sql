begin;

create or replace function public.pace_valid_appearance(value jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(value) = 'object' and jsonb_typeof(value->'colors') = 'object' then
    pg_column_size(value) <= 2048
    and value ?& array['preset','colors','radius','cards','density','sidebar','contrast']
    and (value - array['preset','colors','radius','cards','density','sidebar','contrast']) = '{}'::jsonb
    and coalesce(value->>'preset','') in ('minimal','midnight','ocean','forest','light','dark')
    and coalesce(value->>'radius','') in ('sharp','soft','round')
    and coalesce(value->>'cards','') in ('outlined','raised','flat')
    and coalesce(value->>'density','') in ('compact','comfortable','spacious')
    and coalesce(value->>'sidebar','') in ('subtle','blended','tinted')
    and coalesce(value->>'contrast','') in ('standard','high')
    and (value->'colors') ?& array['light','dark']
    and ((value->'colors') - array['light','dark']) = '{}'::jsonb
    and jsonb_typeof(value->'colors'->'light') = 'object'
    and jsonb_typeof(value->'colors'->'dark') = 'object'
    and not exists (
      select 1
      from (
        select color.* from jsonb_each(
          case when jsonb_typeof(value->'colors'->'light') = 'object' then value->'colors'->'light' else '{}'::jsonb end
        ) as color(key, setting)
        union all
        select dark_color.* from jsonb_each(
          case when jsonb_typeof(value->'colors'->'dark') = 'object' then value->'colors'->'dark' else '{}'::jsonb end
        ) as dark_color(key, setting)
      ) as variants
      where key not in ('primary','secondary','background','surface','text','muted','border')
        or jsonb_typeof(setting) <> 'string'
        or (setting #>> '{}') !~ '^#[0-9a-fA-F]{6}$'
    )
  else false end;
$$;

alter table public.profiles add column if not exists appearance jsonb;
alter table public.profiles drop constraint if exists profiles_valid_appearance;
alter table public.profiles add constraint profiles_valid_appearance
  check (appearance is null or public.pace_valid_appearance(appearance) is true);

commit;
