-- Lead assignment rules (migration 20261219150000_lead_assignment_rules):
-- managers set per-company rules; unowned new leads go to the next eligible
-- person in turn; the owner is notified. Throwaway users, rolled back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(28);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon;

-- A: Company Admin of Goldland, S1/S2: Sales in Goldland, L: Lead Generation
-- in Goldland (enters leads), V: Viewer in Goldland, X: Sales in Abbadi Tech.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','S1','S2','L','V','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'rules-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Rules'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.sale(lbl text) returns bigint language sql as $$
  select id from public.sales where user_id = pg_temp.uid(lbl) $$;
create or replace function pg_temp.role_id(rkey text) returns bigint language sql as $$
  select id from public.access_roles where tenant_id is null and role_key = rkey $$;
create or replace function pg_temp.v(key text) returns bigint language sql as $$ select v from _vars where k = key $$;

insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
values (pg_temp.uid('A'), 1, pg_temp.role_id('company_admin'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('S1'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('S2'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('L'), 1, pg_temp.role_id('lead_gen'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('V'), 1, pg_temp.role_id('viewer'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day');

-- Existing rules on QA must not interfere: park them for this test.
update public.lead_assignment_rules set is_active = false where tenant_id = 1;

create or replace function pg_temp.claims(lbl text) returns void language plpgsql as $$
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
end $$;
create or replace function pg_temp.unclaim() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Runs `sql` as the user; returns the first column of the first row as text,
-- 'ok' when there is none, or the error.
create or replace function pg_temp.run_as(lbl text, sql text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.claims(lbl);
  begin
    execute sql into r;
    r := coalesce(r, 'ok');
  exception when others then
    r := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.unclaim();
  return r;
end $$;

-- L adds a lead; returns the label of the person who owns it.
create or replace function pg_temp.new_lead(lbl text, src text, owner_sale bigint default null) returns text language plpgsql as $$
declare lead_id bigint; owner bigint;
begin
  perform pg_temp.claims(lbl);
  execute format('insert into public.leads (tenant_id, title, stage, source, owner_id) values (1, %L, %L, %L, %s) returning id, owner_id',
                 'Rules test ' || src, 'NEW', src, coalesce(owner_sale::text, 'null'))
    into lead_id, owner;
  perform pg_temp.unclaim();
  insert into _vars values ('last_lead', lead_id) on conflict (k) do update set v = excluded.v;
  return coalesce((select label from _ids where pg_temp.sale(label) = owner), 'sale:' || coalesce(owner::text, 'none'));
end $$;

-- ===================== MANAGING RULES =====================
select is(pg_temp.run_as('A', format(
  'insert into public.lead_assignment_rules (tenant_id, name, source, assignee_user_ids) values (1, %L, %L, array[%L, %L, %L]::uuid[]) returning id',
  '  Website leads ', 'Website', pg_temp.uid('S1'), pg_temp.uid('S2'), pg_temp.uid('S1'))) ~ '^[0-9]+$', true,
  'a company admin can create a rule');
insert into _vars select 'web_rule', id from public.lead_assignment_rules where tenant_id = 1 and name = 'Website leads';
select is((select row(name, source, assignee_user_ids)::text from public.lead_assignment_rules where id = pg_temp.v('web_rule')),
  row('Website leads', 'website', array[pg_temp.uid('S1'), pg_temp.uid('S2')])::text,
  'the name is trimmed, the source lower-cased and repeated people removed');
select alike(pg_temp.run_as('S1', format(
  'insert into public.lead_assignment_rules (tenant_id, name, assignee_user_ids) values (1, %L, array[%L]::uuid[])', 'Mine', pg_temp.uid('S1'))),
  'blocked: new row violates row-level security%', 'a salesperson cannot create rules');
select is(pg_temp.run_as('S1', 'select count(*) from public.lead_assignment_rules'), '0', 'a salesperson cannot see the rules');
select alike(pg_temp.run_as('A', format(
  'insert into public.lead_assignment_rules (tenant_id, name, assignee_user_ids) values (1, %L, array[%L]::uuid[])', 'Viewer rule', pg_temp.uid('V'))),
  'blocked: Someone in this rule cannot work leads in this company', 'a viewer cannot be given leads');
select alike(pg_temp.run_as('A', format(
  'insert into public.lead_assignment_rules (tenant_id, name, assignee_user_ids) values (1, %L, array[%L]::uuid[])', 'Abbadi person', pg_temp.uid('X'))),
  'blocked: Someone in this rule cannot work leads in this company', 'someone from another company cannot be given leads');
select alike(pg_temp.run_as('A', format(
  'insert into public.lead_assignment_rules (tenant_id, name, assignee_user_ids) values (2, %L, array[%L]::uuid[])', 'Other company', pg_temp.uid('X'))),
  'blocked: new row violates row-level security%', 'a company admin cannot create rules for another company');
select is(pg_temp.run_as('X', 'select count(*) from public.lead_assignment_rules where tenant_id = 1'), '0', 'another company cannot see the rules');
select alike(pg_temp.run_as('anon', 'select count(*) from public.lead_assignment_rules'), 'blocked: permission denied%', 'anonymous visitors cannot read rules');
select is(pg_temp.run_as('A', format('update public.lead_assignment_rules set next_index = 7 where id = %s returning next_index', pg_temp.v('web_rule'))), '0',
  'the turn pointer cannot be set by hand');

-- ===================== WHO MAY BE CHOSEN =====================
select is(pg_temp.run_as('A', 'select string_agg(first_name, '','' order by first_name) from public.crm_lead_rule_candidates(1) where last_name = ''Rules'''),
  'A,L,S1,S2', 'candidates are the people who can work leads (not the viewer, not another company)');
select alike(pg_temp.run_as('S1', 'select count(*) from public.crm_lead_rule_candidates(1)'), 'blocked: Only people who manage%',
  'a salesperson cannot list candidates');
select alike(pg_temp.run_as('A', format('select public.crm_lead_assignee_ok(%L, 1)', pg_temp.uid('S1'))), 'blocked: permission denied%',
  'the internal eligibility check is not callable by users');

-- ===================== ASSIGNING IN TURN =====================
select is(pg_temp.new_lead('L', 'website'), 'S1', 'the first unowned website lead goes to the first person');
select is((select owner_user from (select s.user_id as owner_user from public.user_notifications n join public.sales s on s.user_id = n.user_id
           where n.notification_type = 'lead_assigned' and (n.payload ->> 'lead_id')::bigint = pg_temp.v('last_lead')) q), pg_temp.uid('S1'),
  'the new owner is notified with a link to the lead');
select is((select source_meta ->> 'assignment_rule' from public.leads where id = pg_temp.v('last_lead')), 'Website leads',
  'the lead records which rule placed it');
select is(pg_temp.new_lead('L', 'website'), 'S2', 'the next one goes to the second person');
select is(pg_temp.new_lead('L', 'WEBSITE'), 'S1', 'then back to the first, whatever the source''s case');
select is(pg_temp.new_lead('L', 'website', pg_temp.sale('L')), 'L', 'a lead created with an owner keeps that owner');
select is(pg_temp.new_lead('L', 'meta'), 'L', 'with no matching rule the creator owns the lead, as before');

-- ===================== WHICH RULE WINS =====================
select ok(pg_temp.run_as('A', format(
  'insert into public.lead_assignment_rules (tenant_id, name, assignee_user_ids, position) values (1, %L, array[%L]::uuid[], 0) returning id',
  'Everything else', pg_temp.uid('S2'))) ~ '^[0-9]+$', 'an any-source rule can be added');
select is(pg_temp.new_lead('L', 'meta'), 'S2', 'the any-source rule takes leads from other sources');
select is(pg_temp.new_lead('L', 'website'), 'S2', 'a website lead still follows the website rule (its turn is S2)');
select is(pg_temp.run_as('A', format('update public.lead_assignment_rules set is_active = false where id = %s returning is_active', pg_temp.v('web_rule'))), 'false',
  'a rule can be paused');
select is(pg_temp.new_lead('L', 'website'), 'S2', 'a paused rule is skipped');
update public.lead_assignment_rules set is_active = true where id = pg_temp.v('web_rule');

-- S1 is next in the website rule; once suspended, S1 is skipped.
update public.sales set disabled = true where user_id = pg_temp.uid('S1');
select is(pg_temp.new_lead('L', 'website'), 'S2', 'someone who lost access is skipped');
update public.sales set disabled = false where user_id = pg_temp.uid('S1');

-- ===================== ADD LEAD FORM HINT =====================
select is(pg_temp.run_as('L', 'select public.crm_lead_rule_for(1, ''website'')'), 'Website leads',
  'the person adding a lead sees which rule would place it');
select is(pg_temp.run_as('V', 'select public.crm_lead_rule_for(1, ''website'')') || '|' || pg_temp.run_as('X', 'select public.crm_lead_rule_for(1, ''website'')'),
  'ok|ok', 'viewers and other companies learn nothing about the rules');

select * from finish();
ROLLBACK;
