-- Project authorities, permit expiry and import audit. Run inside a transaction
-- that is rolled back:
--   begin; \i migration; \i this file; rollback;
-- Raises if any check fails.
create temp table results(check_name text, expected text, actual text) on commit drop;
grant all on results to authenticated;

do $$
declare
  admin_user uuid := (
    select s.user_id from public.sales s
    where s.user_id is not null and s.administrator and not coalesce(s.disabled, false)
    order by s.id limit 1);
  -- A signed-in identity with no company membership at all.
  outsider uuid := gen_random_uuid();
  project_id bigint;
  ref text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_user, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.projects (tenant_id, reference_no, name, current_stage, status,
    progress_percent, site_location, authorities, completed_authorities, permit_expiry_date)
  values (1, 'GLP-TEST-01-JAN-2025', 'Import test salon', 'Inspection', 'in_progress',
    88, 'Wadi Al Safa 7', '{DDA,DCD,DEWA}', '{DCD}', date '2026-06-17')
  returning id, reference_no into project_id, ref;

  insert into results values
    ('sheet reference kept', 'GLP-TEST-01-JAN-2025', ref),
    ('authorities saved', '{DDA,DCD,DEWA}',
      (select authorities::text from public.projects where id = project_id)),
    ('permit expiry saved', '2026-06-17',
      (select permit_expiry_date::text from public.projects where id = project_id));

  update public.projects
    set completed_authorities = '{DCD,DEWA}', status = 'completed'
    where id = project_id;

  reset role;
  perform set_config('request.jwt.claims', '', true);

  insert into results values
    ('creation audited', '1', (select count(*)::text from public.user_access_audit_events
      where action = 'project.created' and details->>'project_id' = project_id::text
        and actor_user_id = admin_user)),
    ('completion change audited', 'true', (select (details->'changes' ? 'completed_authorities')::text
      from public.user_access_audit_events
      where action = 'project.updated' and details->>'project_id' = project_id::text
      order by id desc limit 1)),
    ('existing projects default to no authorities', '0',
      (select count(*)::text from public.projects where authorities is null or completed_authorities is null));

  -- An account outside the company cannot import projects into it.
  perform set_config('request.jwt.claims',
    json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.projects (tenant_id, reference_no, name, current_stage, status)
    values (1, 'GLP-TEST-02-JAN-2025', 'Outsider project', 'New Project', 'in_progress');
    insert into results values ('outsider blocked from importing', 'blocked', 'ok');
  exception when others then
    insert into results values ('outsider blocked from importing', 'blocked', 'blocked');
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into results values
  ('users cannot call the audit function', 'false',
    has_function_privilege('authenticated', 'public.crm_projects_audit()', 'EXECUTE')::text),
  ('projects keep RLS on', 'true',
    (select relrowsecurity::text from pg_class where oid = 'public.projects'::regclass));

select * from results;

do $$
declare failures text;
begin
  select string_agg(check_name || ': expected ' || expected || ', got ' || actual, '; ')
    into failures from results where expected is distinct from actual;
  if failures is not null then
    raise exception 'project_authorities_permits checks failed: %', failures;
  end if;
end $$;
