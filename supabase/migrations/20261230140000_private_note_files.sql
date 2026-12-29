-- Private storage for files attached to contact and deal notes.
--
-- Note files used the public "attachments" bucket, so anyone with a link could
-- open them.
-- * New note files go to the private "note-files" bucket, at <tenant>/<file>.
-- * A file opens only for people who can read a note that uses it: the policy
--   reads the note tables as the caller, so company, role and record rules apply.
-- * Until a note uses it, only the uploader can open or delete it. The
--   delete_note_attachments function removes files that no note uses anymore.
-- * A note can only gain files its author uploaded. Otherwise, knowing a file's
--   path would be enough to attach it to one's own note and open it.

insert into storage.buckets (id, name, public, file_size_limit)
values ('note-files', 'note-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

create or replace function public.crm_note_file_paths(_attachments jsonb[])
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(file ->> 'path'), '{}'::text[])
    from unnest(_attachments) file
   where file ->> 'bucket' = 'note-files' and file ->> 'path' is not null;
$$;

create index if not exists contact_notes_file_paths_idx
  on public.contact_notes using gin (public.crm_note_file_paths(attachments));
create index if not exists deal_notes_file_paths_idx
  on public.deal_notes using gin (public.crm_note_file_paths(attachments));

-- Finds the notes through the indexes; returns ids only. Whether the caller may
-- read those notes is decided by crm_note_file_readable.
create or replace function public.crm_note_file_notes(_path text)
returns table (kind text, note_id bigint)
language sql stable security definer set search_path = '' as $$
  select 'contact', n.id from public.contact_notes n
   where auth.uid() is not null and public.crm_note_file_paths(n.attachments) @> array[_path]
  union all
  select 'deal', n.id from public.deal_notes n
   where auth.uid() is not null and public.crm_note_file_paths(n.attachments) @> array[_path];
$$;

-- Runs as the caller on purpose: row level security on the notes decides.
create or replace function public.crm_note_file_readable(_path text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.contact_notes n where n.id in
           (select f.note_id from public.crm_note_file_notes(_path) f where f.kind = 'contact'))
      or exists (select 1 from public.deal_notes n where n.id in
           (select f.note_id from public.crm_note_file_notes(_path) f where f.kind = 'deal'));
$$;

create or replace function public.crm_note_file_upload_allowed(_path text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or _path !~ '^[0-9]{1,18}/[^/]+$' then
    return false;
  end if;
  return exists (
    select 1 from unnest(array['contact_notes.create', 'contact_notes.edit',
                               'deal_notes.create', 'deal_notes.edit']) key
     where public.crm_has_permission(auth.uid(), key, split_part(_path, '/', 1)::bigint));
end;
$$;

create or replace function public.crm_guard_note_files()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kept text[] := '{}';
begin
  -- Server functions (inbound email, contact merge) act without a user.
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    kept := public.crm_note_file_paths(old.attachments);
  end if;
  if exists (
    select 1 from unnest(public.crm_note_file_paths(new.attachments)) path
     where path <> all (kept)
       and not exists (
         select 1 from storage.objects o
          where o.bucket_id = 'note-files' and o.name = path and o.owner_id = auth.uid()::text)
  ) then
    raise exception using errcode = '42501',
      message = 'You can only attach files that you uploaded.';
  end if;
  return new;
end;
$$;

revoke all on function public.crm_note_file_paths(jsonb[]) from public, anon;
revoke all on function public.crm_note_file_notes(text) from public, anon;
revoke all on function public.crm_note_file_readable(text) from public, anon;
revoke all on function public.crm_note_file_upload_allowed(text) from public, anon;
revoke all on function public.crm_guard_note_files() from public, anon, authenticated;
grant execute on function public.crm_note_file_paths(jsonb[]) to authenticated, service_role;
grant execute on function public.crm_note_file_notes(text) to authenticated;
grant execute on function public.crm_note_file_readable(text) to authenticated;
grant execute on function public.crm_note_file_upload_allowed(text) to authenticated;

drop trigger if exists crm_guard_note_files on public.contact_notes;
create trigger crm_guard_note_files before insert or update of attachments on public.contact_notes
for each row execute function public.crm_guard_note_files();
drop trigger if exists crm_guard_note_files on public.deal_notes;
create trigger crm_guard_note_files before insert or update of attachments on public.deal_notes
for each row execute function public.crm_guard_note_files();

drop policy if exists crm_note_files_read on storage.objects;
create policy crm_note_files_read on storage.objects for select to authenticated
using (bucket_id = 'note-files' and (
  public.crm_note_file_readable(name)
  or (owner_id = (select auth.uid())::text
      and not exists (select 1 from public.crm_note_file_notes(name)))));

drop policy if exists crm_note_files_upload on storage.objects;
create policy crm_note_files_upload on storage.objects for insert to authenticated
with check (bucket_id = 'note-files' and owner_id = (select auth.uid())::text
  and public.crm_note_file_upload_allowed(name));

drop policy if exists crm_note_files_delete on storage.objects;
create policy crm_note_files_delete on storage.objects for delete to authenticated
using (bucket_id = 'note-files' and owner_id = (select auth.uid())::text
  and not exists (select 1 from public.crm_note_file_notes(name)));
