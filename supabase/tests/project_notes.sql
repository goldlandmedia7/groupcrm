-- Project comments and reviews. Run inside a transaction that is rolled back:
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
  admin_sale bigint := (select s.id from public.sales s where s.user_id = admin_user);
  -- Another active, non-admin CRM user (whatever their role in company 1).
  colleague uuid := (
    select s.user_id from public.sales s
    where s.user_id is not null and s.user_id <> admin_user
      and not s.administrator and not coalesce(s.disabled, false)
    order by s.id limit 1);
  colleague_sees_project boolean;
  colleague_may_remove boolean;
  -- A signed-in identity with no company membership at all.
  outsider uuid := gen_random_uuid();
  project_a bigint;
  project_b bigint;
  note_id bigint;
  review_id bigint;
  affected int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_user, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.projects (tenant_id, name, current_stage, status, progress_percent)
  values (1, 'Notes test villa', 'Submitted', 'in_progress', 50) returning id into project_a;
  insert into public.projects (tenant_id, name, current_stage, status, progress_percent)
  values (1, 'Notes test office', 'Submitted', 'in_progress', 50) returning id into project_b;

  -- The browser sends someone else's author and company; the database ignores both.
  insert into public.project_notes (project_id, tenant_id, sales_id, text)
  values (project_a, 2, admin_sale + 100000, 'Client asked for a revised DM drawing.')
  returning id into note_id;

  insert into results values
    ('author comes from the session', admin_sale::text,
      (select sales_id::text from public.project_notes where id = note_id)),
    ('company comes from the project', '1',
      (select tenant_id::text from public.project_notes where id = note_id)),
    ('a note is a comment by default', 'comment',
      (select kind from public.project_notes where id = note_id));

  insert into public.project_notes (project_id, kind, review_status, text)
  values (project_a, 'review', 'needs_attention', 'DCD comments still open after two weeks.')
  returning id into review_id;
  insert into results values ('review saved with its verdict', 'needs_attention',
    (select review_status from public.project_notes where id = review_id));

  begin
    insert into public.project_notes (project_id, kind, text) values (project_a, 'review', 'No verdict');
    insert into results values ('review without a verdict refused', 'blocked', 'ok');
  exception when others then
    insert into results values ('review without a verdict refused', 'blocked', 'blocked');
  end;

  begin
    insert into public.project_notes (project_id, text) values (project_a, '   ');
    insert into results values ('empty note refused', 'blocked', 'ok');
  exception when others then
    insert into results values ('empty note refused', 'blocked', 'blocked');
  end;

  update public.project_notes set text = 'Client asked for a revised DM and DCD drawing.'
  where id = note_id;
  insert into results values ('author edits own note', 'Client asked for a revised DM and DCD drawing.',
    (select text from public.project_notes where id = note_id));

  begin
    update public.project_notes set project_id = project_b where id = note_id;
    insert into results values ('note cannot move to another project', 'blocked', 'ok');
  exception when others then
    insert into results values ('note cannot move to another project', 'blocked', 'blocked');
  end;

  reset role;
  perform set_config('request.jwt.claims', '', true);

  insert into results values
    ('creation audited', '2', (select count(*)::text from public.user_access_audit_events
      where action = 'project_note.created' and details->>'project_id' = project_a::text)),
    ('edit audited with the previous text', 'Client asked for a revised DM drawing.',
      (select details->>'previous_text' from public.user_access_audit_events
       where action = 'project_note.updated' and details->>'note_id' = note_id::text
       order by id desc limit 1));

  -- Outsider: sees nothing, writes nothing, changes nothing.
  perform set_config('request.jwt.claims',
    json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into results values ('outsider sees no notes', '0',
    (select count(*)::text from public.project_notes where project_id = project_a));
  begin
    insert into public.project_notes (project_id, text) values (project_a, 'Outsider note');
    insert into results values ('outsider cannot add a note', 'blocked', 'ok');
  exception when others then
    insert into results values ('outsider cannot add a note', 'blocked', 'blocked');
  end;
  update public.project_notes set text = 'changed' where id = note_id;
  get diagnostics affected = row_count;
  insert into results values ('outsider cannot edit a note', '0', affected::text);
  delete from public.project_notes where id = note_id;
  get diagnostics affected = row_count;
  insert into results values ('outsider cannot delete a note', '0', affected::text);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- Colleague: reads notes exactly when they can open the project, never edits
  -- someone else's note, removes it only with project manage/delete rights.
  if colleague is not null then
    perform set_config('request.jwt.claims',
      json_build_object('sub', colleague, 'role', 'authenticated')::text, true);
    set local role authenticated;
    colleague_sees_project := exists (select 1 from public.projects where id = project_a);
    colleague_may_remove := colleague_sees_project and (
      public.crm_has_permission(colleague, 'projects.manage', 1)
      or public.crm_has_permission(colleague, 'projects.delete', 1));
    insert into results values ('colleague reads notes when they can open the project',
      colleague_sees_project::text,
      (exists (select 1 from public.project_notes where id = note_id))::text);
    update public.project_notes set text = 'colleague edit' where id = note_id;
    get diagnostics affected = row_count;
    insert into results values ('colleague cannot edit another author''s note', '0', affected::text);
    delete from public.project_notes where id = review_id;
    get diagnostics affected = row_count;
    insert into results values ('colleague removes a note only with manage rights',
      (case when colleague_may_remove then 1 else 0 end)::text, affected::text);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- The author deletes their own note; the text is kept in the audit log.
  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.project_notes where id = note_id;
  get diagnostics affected = row_count;
  insert into results values ('author deletes own note', '1', affected::text);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into results values ('deletion audited with the text', 'Client asked for a revised DM and DCD drawing.',
    (select details->>'text' from public.user_access_audit_events
     where action = 'project_note.deleted' and details->>'note_id' = note_id::text));
end $$;

insert into results values
  ('project notes keep RLS on', 'true',
    (select relrowsecurity::text from pg_class where oid = 'public.project_notes'::regclass)),
  ('anonymous visitors have no access', 'false',
    has_table_privilege('anon', 'public.project_notes', 'SELECT')::text),
  ('users cannot call the audit function', 'false',
    has_function_privilege('authenticated', 'public.crm_project_notes_audit()', 'EXECUTE')::text),
  ('notes are published for live updates', 'true',
    (exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and tablename = 'project_notes'))::text);

select * from results;

do $$
declare failures text;
begin
  select string_agg(check_name || ': expected ' || expected || ', got ' || actual, '; ')
    into failures from results where expected is distinct from actual;
  if failures is not null then
    raise exception 'project_notes checks failed: %', failures;
  end if;
end $$;
