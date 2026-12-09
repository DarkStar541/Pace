alter table public.library_entries add column file_path text, add column file_name text;
alter table public.library_entries add constraint library_entry_file_metadata check (
  (file_path is null and file_name is null)
  or (file_path is not null and file_name is not null
    and file_path ~ ('^' || user_id::text || '/[0-9a-f-]{36}$')
    and char_length(file_name) between 1 and 200)
);
grant insert(file_path, file_name) on public.library_entries to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pace-library', 'pace-library', false, 10485760,
  array['application/pdf','text/plain','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy pace_library_objects_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'pace-library' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy pace_library_objects_read on storage.objects for select to authenticated using (
  bucket_id = 'pace-library' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy pace_library_objects_delete on storage.objects for delete to authenticated using (
  bucket_id = 'pace-library' and (storage.foldername(name))[1] = (select auth.uid())::text
);
