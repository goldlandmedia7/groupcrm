-- Lead to project conversion with advance payment. Run inside a transaction
-- that is rolled back:
--   begin; \i migration; \i this file; rollback;
-- Raises if any check fails.
create temp table results(check_name text, expected text, actual text) on commit drop;
grant all on results to authenticated;

create or replace function pg_temp.convert(
  _deal bigint, _amount numeric, _paid_on date, _method text, _reference text,
  _contract numeric)
returns text language plpgsql as $$
begin
  perform public.crm_convert_deal_to_project(
    _deal, _amount, _paid_on, _method, _reference, _contract,
    current_date + 90, 'Business Bay', null, null, '[]'::jsonb);
  return 'ok';
exception when others then
  return 'blocked: ' || sqlerrm;
end $$;

do $$
declare
  admin_user uuid := (
    select s.user_id from public.sales s
    where s.user_id is not null and s.administrator and not coalesce(s.disabled, false)
    order by s.id limit 1);
  outsider uuid := gen_random_uuid();
  lead_id bigint;
  other_lead bigint;
  project public.projects;
  tomorrow date := (now() at time zone 'Asia/Dubai')::date + 1;
begin
  -- Stage rules on WON are company settings; switch them off for this test only.
  delete from public.deal_stage_rules where upper(to_stage) = 'WON';

  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_user, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.deals (tenant_id, name, stage, amount, description)
  values (1, 'Conversion test villa', 'HOT', 120000, 'DM and DCD approvals')
  returning id into lead_id;
  insert into public.deals (tenant_id, name, stage, amount)
  values (1, 'Conversion test outsider', 'HOT', 50000)
  returning id into other_lead;

  insert into results values
    ('no advance, no project', 'blocked: Enter the advance payment received',
      pg_temp.convert(lead_id, 0, current_date, 'bank_transfer', 'TRX-1', 120000)),
    ('advance dated in the future refused',
      'blocked: The advance payment date cannot be in the future',
      pg_temp.convert(lead_id, 30000, tomorrow, 'bank_transfer', 'TRX-1', 120000)),
    ('advance above the contract value refused',
      'blocked: The advance cannot be more than the contract value',
      pg_temp.convert(lead_id, 130000, current_date, 'bank_transfer', 'TRX-1', 120000)),
    ('bank transfer needs a reference',
      'blocked: Enter the transfer, cheque or card reference of the advance',
      pg_temp.convert(lead_id, 30000, current_date, 'bank_transfer', ' ', 120000)),
    ('nothing created by refused attempts', '0',
      (select count(*)::text from public.projects where deal_id = lead_id)),
    ('converts once the advance is recorded', 'ok',
      pg_temp.convert(lead_id, 30000, current_date, 'bank_transfer', 'TRX-778', 120000));

  select * into project from public.projects where deal_id = lead_id;
  insert into results values
    ('project linked to the lead and its company', 'Conversion test villa / 1',
      project.name || ' / ' || project.tenant_id),
    ('advance kept on the project', '30000.00 bank_transfer TRX-778',
      project.advance_amount || ' ' || project.advance_method || ' ' || project.advance_reference),
    ('project starts at New Project with the lead description',
      'New Project / DM and DCD approvals',
      project.current_stage || ' / ' || project.scope_summary),
    ('lead moved to WON and marked converted', 'WON true',
      (select stage || ' ' || (converted_at is not null) from public.deals where id = lead_id)),
    ('a lead converts only once', 'blocked: This lead is already project ' || project.reference_no,
      pg_temp.convert(lead_id, 30000, current_date, 'cash', null, 120000)),
    ('still one project for the lead', '1',
      (select count(*)::text from public.projects where deal_id = lead_id));

  reset role;
  perform set_config('request.jwt.claims', '', true);

  insert into results values
    ('conversion audited with the advance', '30000.00',
      (select details->>'advance_amount' from public.user_access_audit_events
       where action = 'project.created' and details->>'deal_id' = lead_id::text));

  -- Someone with no access to the lead cannot convert it.
  perform set_config('request.jwt.claims',
    json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into results values
    ('outsider cannot convert a lead',
      'blocked: Lead not found, or you are not allowed to edit it',
      pg_temp.convert(other_lead, 10000, current_date, 'cash', null, 50000));
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into results values
    ('outsider attempt left the lead open', 'HOT',
      (select stage from public.deals where id = other_lead));
end $$;

insert into results values
  ('anonymous visitors cannot convert', 'false',
    has_function_privilege('anon',
      'public.crm_convert_deal_to_project(bigint, numeric, date, text, text, numeric, date, text, text, bigint, jsonb)',
      'EXECUTE')::text),
  ('conversion runs with the caller''s own rights', 'false',
    (select prosecdef::text from pg_proc where proname = 'crm_convert_deal_to_project'));

select * from results;

do $$
declare failures text;
begin
  select string_agg(check_name || ': expected ' || expected || ', got ' || actual, '; ')
    into failures from results where expected is distinct from actual;
  if failures is not null then
    raise exception 'lead_to_project_conversion checks failed: %', failures;
  end if;
end $$;
