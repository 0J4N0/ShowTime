-- Files of Termine: private bucket, one folder per Termin (`<event id>/<random>.pdf`).
-- Max 20 MB per file, only PDFs and images. Members who can see the Termin may upload and open its files;
-- guests can't (same as event.files in src/domain/access.ts). Files are opened through links valid for one hour.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 20971520, array['application/pdf', 'image/*'])
on conflict (id) do nothing;

create policy "open termin files" on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_member() and public.can_see_event((storage.foldername(name))[1]));
create policy "upload termin files" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.is_member() and public.can_see_event((storage.foldername(name))[1]));
