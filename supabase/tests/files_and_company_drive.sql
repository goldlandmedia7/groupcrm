-- Project files and the Company Drive (migration 20261224190000). Creates
-- throwaway users, a project and files, and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _v(label text primary key, val text) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _v, _out to authenticated, anon, service_role;
grant usage on sequence _out_n_seq to authenticated, anon, service_role;

-- A: company admin, company 1. V: viewer, company 1. X: company admin, company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','V','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'files-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null
          and r.role_key = case when i.label = 'V' then 'viewer' else 'company_admin' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.v(lbl text) returns text language sql as $$ select val from _v where label = lbl $$;
create or replace function pg_temp.keep(lbl text, val text) returns void language sql as $$
  insert into _v values (lbl, val) on conflict (label) do update set val = excluded.val $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  elsif lbl = 'svc' then
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    execute 'set local role service_role';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
-- Runs sql as lbl: 'ok', or 'blocked: <message>'.
create or replace function pg_temp.try(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql;
    outcome := 'ok';
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return outcome;
end $$;
-- The first column of the first row sql returns as lbl, or 'blocked: ...'.
create or replace function pg_temp.val(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql into outcome;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return outcome;
end $$;
create or replace function pg_temp.kind(outcome text) returns text language sql as $$
  select split_part(outcome, ':', 1) $$;
-- Starts an upload as lbl and keeps file id and path under key.
create or replace function pg_temp.begin_upload(lbl text, key text, project text, folder text, name text, size bigint)
returns text language plpgsql as $$
declare outcome text;
begin
  outcome := pg_temp.val(lbl, format(
    'select file_id || ''|'' || storage_path from public.crm_file_begin_upload(1, %s, %s, %L, %s, ''application/pdf'')',
    coalesce(project, 'null'), coalesce(folder, 'null'), name, size));
  if outcome not like 'blocked%' then
    perform pg_temp.keep(key, split_part(outcome, '|', 1));
    perform pg_temp.keep(key || '.path', split_part(outcome, '|', 2));
    return 'ok';
  end if;
  return outcome;
end $$;
create or replace function pg_temp.store(lbl text, path text, size int) returns text language plpgsql as $$
begin
  return pg_temp.try(lbl, format(
    'insert into storage.objects (bucket_id, name, metadata) values (''crm-files'', %L, %L::jsonb)',
    path, json_build_object('size', size)::text));
end $$;

-- The project the files belong to, created by A.
do $$
begin
  perform pg_temp.keep('project', pg_temp.val('A', $q$
    insert into public.projects (tenant_id, name, current_stage, status, progress_percent, contract_value, start_date, target_completion_date)
    values (1, 'Files test project', 'New Project', 'in_progress', 0, 0, current_date, current_date + 30)
    returning id::text$q$));
end $$;

do $$
declare p text := pg_temp.v('project');
begin
  -- ---------- Company Drive folders ----------
  perform pg_temp.keep('policies', pg_temp.val('A', 'select public.crm_folder_create(1, null, null, ''  Test Policies '')::text'));
  perform pg_temp.rec('an admin creates a Company Drive folder', 'true', (pg_temp.v('policies') ~ '^[0-9]+$')::text);
  perform pg_temp.rec('the folder name is trimmed', 'Test Policies',
    (select name from public.file_folders where id = pg_temp.v('policies')::bigint));
  perform pg_temp.rec('a folder name used here is refused, ignoring case', 'blocked: A folder called test policies already exists here.',
    pg_temp.try('A', 'select public.crm_folder_create(1, null, null, ''test policies'')'));
  perform pg_temp.rec('slashes in a folder name become spaces', 'Test HR Forms',
    pg_temp.val('A', 'select name from public.file_folders where id = public.crm_folder_create(1, null, null, ''Test HR/Forms'')'));
  perform pg_temp.rec('a blank folder name is refused', 'blocked: Enter a name.',
    pg_temp.try('A', 'select public.crm_folder_create(1, null, null, ''  '')'));
  perform pg_temp.rec('a viewer cannot create a drive folder', 'blocked: You do not have permission to change the Company Drive.',
    pg_temp.try('V', 'select public.crm_folder_create(1, null, null, ''Test Viewer'')'));
  perform pg_temp.rec('another company cannot create a folder in this drive', 'blocked: You do not have permission to change the Company Drive.',
    pg_temp.try('X', 'select public.crm_folder_create(1, null, null, ''Test Intruder'')'));
  perform pg_temp.rec('a viewer sees the drive folders', '2',
    pg_temp.val('V', 'select count(*)::text from public.file_folders where tenant_id = 1 and project_id is null and name like ''Test %'''));
  perform pg_temp.rec('another company sees none of them', '0',
    pg_temp.val('X', 'select count(*)::text from public.file_folders where tenant_id = 1'));
  perform pg_temp.rec('anonymous callers cannot create folders', 'blocked',
    pg_temp.kind(pg_temp.try('anon', 'select public.crm_folder_create(1, null, null, ''Test Anon'')')));

  -- ---------- Project folders ----------
  perform pg_temp.rec('opening a project''s files creates its standard folders', '6',
    pg_temp.val('A', format('select public.crm_files_ensure_project_folders(%s)::text', p)));
  perform pg_temp.rec('opening them again creates nothing', '0',
    pg_temp.val('A', format('select public.crm_files_ensure_project_folders(%s)::text', p)));
  perform pg_temp.rec('a viewer cannot create project folders', 'blocked: You do not have permission to change this project''s files.',
    pg_temp.try('V', format('select public.crm_files_ensure_project_folders(%s)', p)));
  perform pg_temp.rec('another company sees no project folders', '0',
    pg_temp.val('X', format('select count(*)::text from public.file_folders where project_id = %s', p)));
  perform pg_temp.keep('drawings', (select id::text from public.file_folders where project_id = p::bigint and name = 'Drawings'));

  -- ---------- Starting uploads ----------
  perform pg_temp.rec('an admin starts a drive upload', 'ok', pg_temp.begin_upload('A', 'f1', null, pg_temp.v('policies'), 'Handbook.PDF', 1000));
  perform pg_temp.rec('the storage path is in the company drive', 'true', (pg_temp.v('f1.path') ~ '^1/drive/[0-9a-f-]{36}\.pdf$')::text);
  perform pg_temp.rec('a program file is refused', 'blocked: This type of file cannot be stored. Use PDF, Office, image, drawing (DWG, DXF) or ZIP files.',
    pg_temp.begin_upload('A', 'bad', null, null, 'setup.exe', 1000));
  perform pg_temp.rec('a file without an extension is refused', 'blocked',
    pg_temp.kind(pg_temp.begin_upload('A', 'bad', null, null, 'README', 1000)));
  perform pg_temp.rec('an empty file is refused', 'blocked: The file is empty.',
    pg_temp.begin_upload('A', 'bad', null, null, 'empty.pdf', 0));
  perform pg_temp.rec('a file over 5 GB is refused', 'blocked: A file can be at most 5 GB.',
    pg_temp.begin_upload('A', 'bad', null, null, 'huge.zip', 5368709121));
  perform pg_temp.rec('a project file cannot go into a drive folder', 'blocked: That folder is not in this drive.',
    pg_temp.begin_upload('A', 'bad', p, pg_temp.v('policies'), 'plan.pdf', 1000));
  perform pg_temp.rec('a viewer cannot upload to the drive', 'blocked: You do not have permission to change the Company Drive.',
    pg_temp.begin_upload('V', 'bad', null, null, 'viewer.pdf', 1000));
  perform pg_temp.rec('another company cannot upload to this project', 'blocked: You do not have permission to change this project''s files.',
    pg_temp.begin_upload('X', 'bad', p, null, 'intruder.pdf', 1000));
  perform pg_temp.rec('the uploader sees their upload in progress', '1',
    pg_temp.val('A', format('select count(*)::text from public.files where id = %s', pg_temp.v('f1'))));
  perform pg_temp.rec('others do not see an upload in progress', '0',
    pg_temp.val('V', format('select count(*)::text from public.files where id = %s', pg_temp.v('f1'))));

  -- ---------- Storage ----------
  perform pg_temp.rec('a viewer cannot upload to someone else''s path', 'blocked',
    pg_temp.kind(pg_temp.store('V', pg_temp.v('f1.path'), 1200)));
  perform pg_temp.rec('nobody can upload to a path that was not handed out', 'blocked',
    pg_temp.kind(pg_temp.store('A', '1/drive/made-up.pdf', 1200)));
  perform pg_temp.rec('the uploader can upload to the path handed out', 'ok', pg_temp.store('A', pg_temp.v('f1.path'), 1200));
  perform pg_temp.rec('nobody reads the bucket directly', '0',
    pg_temp.val('A', 'select count(*)::text from storage.objects where bucket_id = ''crm-files'''));

  -- ---------- Finishing uploads ----------
  perform pg_temp.rec('another user cannot finish the upload', 'blocked: That upload was not found.',
    pg_temp.try('V', format('select public.crm_file_complete_upload(%s)', pg_temp.v('f1'))));
  perform pg_temp.rec('the uploader finishes the upload', 'ok',
    pg_temp.try('A', format('select public.crm_file_complete_upload(%s)', pg_temp.v('f1'))));
  perform pg_temp.rec('the stored size is recorded', '1200',
    (select size_bytes::text from public.files where id = pg_temp.v('f1')::bigint));
  perform pg_temp.rec('a finished upload cannot be finished again', 'blocked: That upload was not found.',
    pg_temp.try('A', format('select public.crm_file_complete_upload(%s)', pg_temp.v('f1'))));
  perform pg_temp.rec('an upload whose bytes never arrived cannot be finished', 'ok',
    pg_temp.begin_upload('A', 'f2', null, null, 'missing.pdf', 1000));
  perform pg_temp.rec('finishing it is refused', 'blocked: The file did not finish uploading. Try again.',
    pg_temp.try('A', format('select public.crm_file_complete_upload(%s)', pg_temp.v('f2'))));
  perform pg_temp.rec('a viewer sees the finished drive file', '1',
    pg_temp.val('V', format('select count(*)::text from public.files where id = %s', pg_temp.v('f1'))));
  perform pg_temp.rec('another company does not see it', '0',
    pg_temp.val('X', format('select count(*)::text from public.files where id = %s', pg_temp.v('f1'))));
  perform pg_temp.rec('the upload is in the audit log', '1',
    (select count(*)::text from public.user_access_audit_events
      where action = 'file.uploaded' and actor_user_id = pg_temp.uid('A')
        and (details ->> 'file_id')::bigint = pg_temp.v('f1')::bigint));

  -- ---------- Project files ----------
  perform pg_temp.rec('an admin uploads a project drawing', 'ok', pg_temp.begin_upload('A', 'f3', p, pg_temp.v('drawings'), 'GA plan.dwg', 5000));
  perform pg_temp.rec('the storage path is under the project', 'true',
    (pg_temp.v('f3.path') like '1/project-' || p || '/%.dwg')::text);
  perform pg_temp.rec('its bytes are uploaded', 'ok', pg_temp.store('A', pg_temp.v('f3.path'), 5000));
  perform pg_temp.rec('the drawing is finished', 'ok',
    pg_temp.try('A', format('select public.crm_file_complete_upload(%s)', pg_temp.v('f3'))));
  perform pg_temp.rec('another company does not see the project file', '0',
    pg_temp.val('X', format('select count(*)::text from public.files where id = %s', pg_temp.v('f3'))));
  perform pg_temp.rec('a project with files cannot be deleted while they remain', 'blocked',
    pg_temp.kind(pg_temp.try('svc', format('delete from public.projects where id = %s', p))));

  -- ---------- Direct writes are refused ----------
  perform pg_temp.rec('files cannot be inserted directly', 'blocked',
    pg_temp.kind(pg_temp.try('A', 'insert into public.files (tenant_id, name, extension, size_bytes, storage_path, status) values (1, ''x.pdf'', ''pdf'', 1, ''1/drive/x.pdf'', ''ready'')')));
  perform pg_temp.rec('files cannot be updated directly', 'blocked',
    pg_temp.kind(pg_temp.try('A', format('update public.files set name = ''x.pdf'' where id = %s', pg_temp.v('f1')))));
  perform pg_temp.rec('folders cannot be deleted directly', 'blocked',
    pg_temp.kind(pg_temp.try('A', format('delete from public.file_folders where id = %s', pg_temp.v('policies')))));

  -- ---------- Rename, move, delete, restore ----------
  perform pg_temp.rec('a viewer cannot rename a file', 'blocked: You do not have permission to change the Company Drive.',
    pg_temp.try('V', format('select public.crm_file_rename(%s, ''Viewer.pdf'')', pg_temp.v('f1'))));
  perform pg_temp.rec('an admin renames a file', 'ok',
    pg_temp.try('A', format('select public.crm_file_rename(%s, '' Handbook 2026.pdf '')', pg_temp.v('f1'))));
  perform pg_temp.rec('the new name is saved', 'Handbook 2026.pdf',
    (select name from public.files where id = pg_temp.v('f1')::bigint));
  perform pg_temp.rec('a drive file moves to the top of the drive', 'ok',
    pg_temp.try('A', format('select public.crm_file_move(%s, null)', pg_temp.v('f1'))));
  perform pg_temp.rec('a drive file cannot move into a project folder', 'blocked: That folder is not in this drive.',
    pg_temp.try('A', format('select public.crm_file_move(%s, %s)', pg_temp.v('f1'), pg_temp.v('drawings'))));
  perform pg_temp.rec('a viewer cannot delete a file', 'blocked: You do not have permission to change the Company Drive.',
    pg_temp.try('V', format('select public.crm_file_trash(%s)', pg_temp.v('f1'))));
  perform pg_temp.rec('an admin moves a file to the trash', 'ok',
    pg_temp.try('A', format('select public.crm_file_trash(%s)', pg_temp.v('f1'))));
  perform pg_temp.rec('a viewer no longer sees it', '0',
    pg_temp.val('V', format('select count(*)::text from public.files where id = %s', pg_temp.v('f1'))));
  perform pg_temp.rec('the admin sees it in the trash', '1',
    pg_temp.val('A', format('select count(*)::text from public.files where id = %s and deleted_at is not null', pg_temp.v('f1'))));
  perform pg_temp.rec('the deletion is in the audit log', '1',
    (select count(*)::text from public.user_access_audit_events
      where action = 'file.deleted' and (details ->> 'file_id')::bigint = pg_temp.v('f1')::bigint));
  perform pg_temp.rec('an admin restores it', 'ok',
    pg_temp.try('A', format('select public.crm_file_restore(%s)', pg_temp.v('f1'))));
  perform pg_temp.rec('the viewer sees it again', '1',
    pg_temp.val('V', format('select count(*)::text from public.files where id = %s', pg_temp.v('f1'))));

  -- ---------- Folder deletion ----------
  perform pg_temp.rec('a folder with files cannot be deleted', 'blocked: Empty the folder first: move or delete its files and subfolders.',
    pg_temp.try('A', format('select public.crm_folder_delete(%s)', pg_temp.v('drawings'))));
  perform pg_temp.rec('an empty folder is deleted', 'ok',
    pg_temp.try('A', format('select public.crm_folder_delete(%s)', pg_temp.v('policies'))));
  perform pg_temp.rec('it is gone', '0',
    (select count(*)::text from public.file_folders where id = pg_temp.v('policies')::bigint));

  -- ---------- Downloads are recorded only by the server ----------
  perform pg_temp.rec('a user cannot record a download', 'blocked',
    pg_temp.kind(pg_temp.try('A', format('select public.crm_file_record_download(%L, %s)', pg_temp.uid('A'), pg_temp.v('f1')))));
  perform pg_temp.rec('the server records a download', 'ok',
    pg_temp.try('svc', format('select public.crm_file_record_download(%L, %s)', pg_temp.uid('V'), pg_temp.v('f1'))));
  perform pg_temp.rec('the download names who downloaded it', '1',
    (select count(*)::text from public.user_access_audit_events
      where action = 'file.downloaded' and actor_user_id = pg_temp.uid('V')
        and (details ->> 'file_id')::bigint = pg_temp.v('f1')::bigint));

  -- ---------- Structure ----------
  perform pg_temp.rec('the bucket is private', 'false', (select public::text from storage.buckets where id = 'crm-files'));
  perform pg_temp.rec('row security is on for both tables', '2',
    (select count(*)::text from pg_class where oid in ('public.files'::regclass, 'public.file_folders'::regclass) and relrowsecurity));
  perform pg_temp.rec('viewers have the drive permission', 'true',
    public.crm_has_permission(pg_temp.uid('V'), 'drive.view', 1)::text);
  perform pg_temp.rec('viewers cannot manage the drive', 'false',
    public.crm_has_permission(pg_temp.uid('V'), 'drive.manage', 1)::text);
end $$;

-- One TAP line per recorded check.
select ok(actual is not distinct from expected, check_name || ' (expected ' || coalesce(expected, 'null') || ', got ' || coalesce(actual, 'null') || ')')
  from _out order by n;

select * from finish();
ROLLBACK;
