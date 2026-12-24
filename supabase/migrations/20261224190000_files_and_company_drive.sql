-- Files in the CRM, phase 1: project files and a Company Drive per company.
--
-- File details live in public.files / public.file_folders; the bytes live in
-- the private storage bucket "crm-files". The CRM lists rows from the
-- database and opens a file only when someone asks for it, so the size of
-- the drive does not slow the app down.
--
-- Access
-- * Project files follow the project: whoever can see the project sees its
--   files; whoever can edit it (projects.edit, within their record scope)
--   uploads, renames, moves and deletes.
-- * Company Drive files (project_id is null): drive.view to see,
--   drive.manage to change. Every built-in role may see its company's drive;
--   admins and managers manage it.
-- * The tables are read-only for users; every change goes through the
--   functions below, which check the caller.
-- * Storage: users may only upload to a path the database handed them for a
--   pending upload of their own. Nobody reads the bucket directly; downloads
--   go through the file-download edge function, which checks access, records
--   the download and returns a link valid for 5 minutes.
-- * Deleting moves a file to the trash (restorable). Purging old trash is a
--   later step.
-- Uploads, deletions, restores and downloads are written to the audit log.

-- ---------------------------------------------------------------------------
-- 1. Permissions
-- ---------------------------------------------------------------------------
insert into public.access_permissions (permission_key, module, action, description)
values
  ('drive.list', 'drive', 'list', 'See the Company Drive'),
  ('drive.view', 'drive', 'view', 'Open files in the Company Drive'),
  ('drive.manage', 'drive', 'manage', 'Upload, organise and delete Company Drive files')
on conflict (permission_key) do nothing;

insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope)
select r.id, k.key, true, case when r.role_key = 'super_admin' then 'group' else 'tenant' end
from public.access_roles r
cross join (values ('drive.list'), ('drive.view')) as k(key)
where r.tenant_id is null
on conflict (role_id, permission_key) do nothing;

insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope)
select r.id, 'drive.manage', true, case when r.role_key = 'super_admin' then 'group' else 'tenant' end
from public.access_roles r
where r.tenant_id is null
  and r.role_key in ('super_admin', 'company_admin', 'company_manager')
on conflict (role_id, permission_key) do nothing;

insert into public.access_tasks (task_key, label, area, includes, sort_order) values
  ('drive.list', 'See company files', 'Files',
     array['drive.list', 'drive.view'], 100),
  ('drive.manage', 'Upload and organise company files', 'Files',
     array['drive.list', 'drive.view', 'drive.manage'], 101)
on conflict (task_key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table public.file_folders (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  project_id bigint references public.projects (id) on delete cascade,
  parent_id bigint references public.file_folders (id) on delete cascade,
  name text not null
    check (char_length(btrim(name)) between 1 and 120 and name !~ '[/\\]'),
  sort_order integer not null default 0,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index file_folders_unique_name on public.file_folders
  (tenant_id, coalesce(project_id, 0), coalesce(parent_id, 0), lower(btrim(name)));
create index file_folders_project_idx on public.file_folders (project_id);
create index file_folders_parent_idx on public.file_folders (parent_id);

create table public.files (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  -- A project with files cannot be deleted until its files are removed.
  project_id bigint references public.projects (id) on delete restrict,
  folder_id bigint references public.file_folders (id) on delete restrict,
  name text not null
    check (char_length(btrim(name)) between 1 and 200 and name !~ '[/\\]'),
  extension text not null check (extension ~ '^[a-z0-9]{1,10}$'),
  mime_type text check (mime_type is null or char_length(mime_type) <= 150),
  size_bytes bigint not null check (size_bytes > 0),
  storage_path text not null unique,
  status text not null default 'pending' check (status in ('pending', 'ready')),
  uploaded_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null
);

create index files_listing_idx on public.files (tenant_id, project_id, folder_id)
  where deleted_at is null;
create index files_folder_idx on public.files (folder_id);
create index files_project_idx on public.files (project_id);

alter table public.file_folders enable row level security;
alter table public.files enable row level security;
revoke all on public.file_folders, public.files from anon, authenticated;
grant select on public.file_folders, public.files to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Access helper
-- ---------------------------------------------------------------------------
-- May the caller see (_write = false) or change (_write = true) files of this
-- company and project (null project = the Company Drive)?
create or replace function public.crm_files_can(
  _tenant_id bigint, _project_id bigint, _write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  if _project_id is null then
    return public.crm_can_access_record(
      case when _write then array['drive.manage']
           else array['drive.list', 'drive.view', 'drive.manage'] end,
      _tenant_id, null);
  end if;
  return exists (
    select 1 from public.projects p
     where p.id = _project_id and p.tenant_id = _tenant_id
       and public.crm_can_access_record(
             case when _write then array['projects.edit']
                  else array['projects.list', 'projects.show', 'projects.view'] end,
             p.tenant_id,
             public.crm_project_owner_ids(p.id, p.created_by, p.engineer_id)));
end;
$$;

revoke all on function public.crm_files_can(bigint, bigint, boolean) from public, anon;
grant execute on function public.crm_files_can(bigint, bigint, boolean) to authenticated;

create policy file_folders_read on public.file_folders
  for select to authenticated
  using (public.crm_files_can(tenant_id, project_id, false));

-- Ready files to those who may see them; your own uploads in progress; the
-- trash to those who may change the files.
create policy files_read on public.files
  for select to authenticated
  using (
    (status = 'ready' and deleted_at is null
       and public.crm_files_can(tenant_id, project_id, false))
    or (status = 'pending' and uploaded_by = auth.uid())
    or (deleted_at is not null and public.crm_files_can(tenant_id, project_id, true)));

-- ---------------------------------------------------------------------------
-- 4. Internal checks
-- ---------------------------------------------------------------------------
create or replace function public.crm_files_require(
  _tenant_id bigint, _project_id bigint)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in first.';
  end if;
  if not public.crm_files_can(_tenant_id, _project_id, true) then
    raise exception using errcode = '42501',
      message = case when _project_id is null
        then 'You do not have permission to change the Company Drive.'
        else 'You do not have permission to change this project''s files.' end;
  end if;
end;
$$;

-- A folder of the same company and project, or null for the top level.
create or replace function public.crm_files_check_folder(
  _folder_id bigint, _tenant_id bigint, _project_id bigint)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if _folder_id is null then
    return;
  end if;
  if not exists (
    select 1 from public.file_folders f
     where f.id = _folder_id and f.tenant_id = _tenant_id
       and f.project_id is not distinct from _project_id) then
    raise exception using errcode = '23514', message = 'That folder is not in this drive.';
  end if;
end;
$$;

create or replace function public.crm_files_clean_name(_name text, _max integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned text := btrim(regexp_replace(coalesce(_name, ''), '[/\\[:cntrl:]]+', ' ', 'g'));
begin
  if cleaned = '' then
    raise exception using errcode = '23514', message = 'Enter a name.';
  end if;
  if char_length(cleaned) > _max then
    raise exception using errcode = '23514',
      message = format('A name can have at most %s characters.', _max);
  end if;
  return cleaned;
end;
$$;

create or replace function public.crm_files_audit(
  _action text, _tenant_id bigint, _details jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (auth.uid(), _tenant_id, _action, _details);
$$;

revoke all on function public.crm_files_require(bigint, bigint) from public, anon, authenticated;
revoke all on function public.crm_files_check_folder(bigint, bigint, bigint) from public, anon, authenticated;
revoke all on function public.crm_files_clean_name(text, integer) from public, anon, authenticated;
revoke all on function public.crm_files_audit(text, bigint, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Folders
-- ---------------------------------------------------------------------------
create or replace function public.crm_folder_create(
  _tenant_id bigint, _project_id bigint, _parent_id bigint, _name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder_id bigint;
  clean text := public.crm_files_clean_name(_name, 120);
begin
  perform public.crm_files_require(_tenant_id, _project_id);
  perform public.crm_files_check_folder(_parent_id, _tenant_id, _project_id);
  begin
    insert into public.file_folders (tenant_id, project_id, parent_id, name)
    values (_tenant_id, _project_id, _parent_id, clean)
    returning id into folder_id;
  exception when unique_violation then
    raise exception using errcode = '23505', message = format('A folder called %s already exists here.', clean);
  end;
  return folder_id;
end;
$$;

create or replace function public.crm_folder_rename(_folder_id bigint, _name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder record;
  clean text := public.crm_files_clean_name(_name, 120);
begin
  select * into folder from public.file_folders where id = _folder_id;
  if folder.id is null then
    raise exception using errcode = 'P0002', message = 'That folder no longer exists.';
  end if;
  perform public.crm_files_require(folder.tenant_id, folder.project_id);
  begin
    update public.file_folders set name = clean, updated_at = now() where id = _folder_id;
  exception when unique_violation then
    raise exception using errcode = '23505', message = format('A folder called %s already exists here.', clean);
  end;
end;
$$;

-- Only an empty folder (no files, trashed ones included, and no subfolders)
-- can be deleted, so nothing is lost by accident.
create or replace function public.crm_folder_delete(_folder_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder record;
begin
  select * into folder from public.file_folders where id = _folder_id;
  if folder.id is null then
    return;
  end if;
  perform public.crm_files_require(folder.tenant_id, folder.project_id);
  if exists (select 1 from public.files where folder_id = _folder_id)
     or exists (select 1 from public.file_folders where parent_id = _folder_id) then
    raise exception using errcode = '23503',
      message = 'Empty the folder first: move or delete its files and subfolders.';
  end if;
  delete from public.file_folders where id = _folder_id;
  perform public.crm_files_audit('folder.deleted', folder.tenant_id,
    jsonb_build_object('folder_id', folder.id, 'name', folder.name, 'project_id', folder.project_id));
end;
$$;

-- The standard folders of a project, created the first time someone who may
-- change its files opens them. Returns how many were created.
create or replace function public.crm_files_ensure_project_folders(_project_id bigint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  project record;
  created integer;
begin
  select id, tenant_id into project from public.projects where id = _project_id;
  if project.id is null then
    raise exception using errcode = 'P0002', message = 'That project no longer exists.';
  end if;
  perform public.crm_files_require(project.tenant_id, project.id);
  if exists (select 1 from public.file_folders where project_id = project.id) then
    return 0;
  end if;
  insert into public.file_folders (tenant_id, project_id, name, sort_order)
  select project.tenant_id, project.id, f.name, f.ord
  from (values ('Drawings', 1), ('Submissions', 2), ('Authority Comments', 3),
               ('Approvals and NOC', 4), ('Site Photos', 5), ('Handover', 6)) as f(name, ord);
  get diagnostics created = row_count;
  return created;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Files
-- ---------------------------------------------------------------------------
-- File types the CRM stores: documents, images, drawings and archives.
create or replace function public.crm_files_allowed_extension(_extension text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select _extension = any (array[
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'rtf',
    'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'tif', 'tiff',
    'dwg', 'dxf', 'dwf', 'zip', 'msg', 'eml', 'kmz']);
$$;

grant execute on function public.crm_files_allowed_extension(text) to authenticated;

-- Step 1 of an upload: checks access, the name, type and size, and hands out
-- the storage path the browser may upload to.
create or replace function public.crm_file_begin_upload(
  _tenant_id bigint, _project_id bigint, _folder_id bigint,
  _name text, _size_bytes bigint, _mime_type text)
returns table (file_id bigint, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := public.crm_files_clean_name(_name, 200);
  ext text := lower(substring(clean from '\.([A-Za-z0-9]{1,10})$'));
  path text;
  new_id bigint;
begin
  perform public.crm_files_require(_tenant_id, _project_id);
  perform public.crm_files_check_folder(_folder_id, _tenant_id, _project_id);
  if ext is null or not public.crm_files_allowed_extension(ext) then
    raise exception using errcode = '23514',
      message = 'This type of file cannot be stored. Use PDF, Office, image, drawing (DWG, DXF) or ZIP files.';
  end if;
  if _size_bytes is null or _size_bytes <= 0 then
    raise exception using errcode = '23514', message = 'The file is empty.';
  end if;
  if _size_bytes > 5368709120 then
    raise exception using errcode = '23514', message = 'A file can be at most 5 GB.';
  end if;
  path := _tenant_id || '/' || coalesce('project-' || _project_id, 'drive') || '/'
          || gen_random_uuid() || '.' || ext;
  insert into public.files (tenant_id, project_id, folder_id, name, extension, mime_type,
                            size_bytes, storage_path, status)
  values (_tenant_id, _project_id, _folder_id, clean, ext, left(nullif(btrim(_mime_type), ''), 150),
          _size_bytes, path, 'pending')
  returning id into new_id;
  return query select new_id, path;
end;
$$;

-- Step 2: after the browser uploaded the bytes, the file becomes visible.
create or replace function public.crm_file_complete_upload(_file_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
  stored_size bigint;
begin
  select * into f from public.files where id = _file_id for update;
  if f.id is null or f.uploaded_by is distinct from auth.uid() or f.status <> 'pending' then
    raise exception using errcode = 'P0002', message = 'That upload was not found.';
  end if;
  select coalesce((o.metadata ->> 'size')::bigint, 0) into stored_size
    from storage.objects o where o.bucket_id = 'crm-files' and o.name = f.storage_path;
  if stored_size is null then
    raise exception using errcode = 'P0002', message = 'The file did not finish uploading. Try again.';
  end if;
  update public.files
     set status = 'ready', size_bytes = greatest(stored_size, 1), updated_at = now()
   where id = f.id;
  perform public.crm_files_audit('file.uploaded', f.tenant_id, jsonb_build_object(
    'file_id', f.id, 'name', f.name, 'project_id', f.project_id, 'size_bytes', stored_size));
end;
$$;

create or replace function public.crm_file_rename(_file_id bigint, _name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
  clean text := public.crm_files_clean_name(_name, 200);
begin
  select * into f from public.files where id = _file_id and status = 'ready';
  if f.id is null then
    raise exception using errcode = 'P0002', message = 'That file no longer exists.';
  end if;
  perform public.crm_files_require(f.tenant_id, f.project_id);
  update public.files set name = clean, updated_at = now() where id = f.id;
end;
$$;

create or replace function public.crm_file_move(_file_id bigint, _folder_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
begin
  select * into f from public.files where id = _file_id and status = 'ready';
  if f.id is null then
    raise exception using errcode = 'P0002', message = 'That file no longer exists.';
  end if;
  perform public.crm_files_require(f.tenant_id, f.project_id);
  perform public.crm_files_check_folder(_folder_id, f.tenant_id, f.project_id);
  update public.files set folder_id = _folder_id, updated_at = now() where id = f.id;
end;
$$;

create or replace function public.crm_file_trash(_file_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
begin
  select * into f from public.files where id = _file_id and status = 'ready' and deleted_at is null;
  if f.id is null then
    return;
  end if;
  perform public.crm_files_require(f.tenant_id, f.project_id);
  update public.files set deleted_at = now(), deleted_by = auth.uid(), updated_at = now()
   where id = f.id;
  perform public.crm_files_audit('file.deleted', f.tenant_id, jsonb_build_object(
    'file_id', f.id, 'name', f.name, 'project_id', f.project_id));
end;
$$;

create or replace function public.crm_file_restore(_file_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
begin
  select * into f from public.files where id = _file_id and deleted_at is not null;
  if f.id is null then
    return;
  end if;
  perform public.crm_files_require(f.tenant_id, f.project_id);
  update public.files set deleted_at = null, deleted_by = null, updated_at = now()
   where id = f.id;
  perform public.crm_files_audit('file.restored', f.tenant_id, jsonb_build_object(
    'file_id', f.id, 'name', f.name, 'project_id', f.project_id));
end;
$$;

-- Called by the file-download edge function (service role) after it checked,
-- as the user, that they can see the file.
create or replace function public.crm_file_record_download(_actor_id uuid, _file_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception using errcode = '42501', message = 'Not allowed.';
  end if;
  select id, tenant_id, name, project_id into f from public.files where id = _file_id;
  if f.id is null then
    return;
  end if;
  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (_actor_id, f.tenant_id, 'file.downloaded', jsonb_build_object(
    'file_id', f.id, 'name', f.name, 'project_id', f.project_id));
end;
$$;

revoke all on function public.crm_folder_create(bigint, bigint, bigint, text) from public, anon;
revoke all on function public.crm_folder_rename(bigint, text) from public, anon;
revoke all on function public.crm_folder_delete(bigint) from public, anon;
revoke all on function public.crm_files_ensure_project_folders(bigint) from public, anon;
revoke all on function public.crm_file_begin_upload(bigint, bigint, bigint, text, bigint, text) from public, anon;
revoke all on function public.crm_file_complete_upload(bigint) from public, anon;
revoke all on function public.crm_file_rename(bigint, text) from public, anon;
revoke all on function public.crm_file_move(bigint, bigint) from public, anon;
revoke all on function public.crm_file_trash(bigint) from public, anon;
revoke all on function public.crm_file_restore(bigint) from public, anon;
revoke all on function public.crm_file_record_download(uuid, bigint) from public, anon, authenticated;
grant execute on function public.crm_folder_create(bigint, bigint, bigint, text) to authenticated;
grant execute on function public.crm_folder_rename(bigint, text) to authenticated;
grant execute on function public.crm_folder_delete(bigint) to authenticated;
grant execute on function public.crm_files_ensure_project_folders(bigint) to authenticated;
grant execute on function public.crm_file_begin_upload(bigint, bigint, bigint, text, bigint, text) to authenticated;
grant execute on function public.crm_file_complete_upload(bigint) to authenticated;
grant execute on function public.crm_file_rename(bigint, text) to authenticated;
grant execute on function public.crm_file_move(bigint, bigint) to authenticated;
grant execute on function public.crm_file_trash(bigint) to authenticated;
grant execute on function public.crm_file_restore(bigint) to authenticated;
grant execute on function public.crm_file_record_download(uuid, bigint) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Storage
-- ---------------------------------------------------------------------------
-- Private bucket; the size limit is the project's global upload limit.
insert into storage.buckets (id, name, public)
values ('crm-files', 'crm-files', false)
on conflict (id) do update set public = false;

-- An upload is allowed only to the exact path of the caller's own pending
-- upload, started within the last day.
create or replace function public.crm_file_upload_allowed(_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.files f
     where f.storage_path = _path and f.status = 'pending'
       and f.uploaded_by = auth.uid()
       and f.created_at > now() - interval '1 day');
$$;

revoke all on function public.crm_file_upload_allowed(text) from public, anon;
grant execute on function public.crm_file_upload_allowed(text) to authenticated;

drop policy if exists crm_files_upload on storage.objects;
create policy crm_files_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'crm-files' and public.crm_file_upload_allowed(name));
