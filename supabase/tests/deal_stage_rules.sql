-- Deal stage rules (migration 20261219180000_deal_stage_rules): a deal enters
-- a stage only once that stage's required details are filled in; rules are
-- managed per company by people who edit every deal there. Throwaway users,
-- rolled back. pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(22);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon;

-- A: Company Admin of Goldland, S: Sales in Goldland (owns the deals),
-- V: Viewer in Goldland, X: Sales in Abbadi Tech.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','S','V','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'stage-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Stage'), false, now(), now(), now());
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
       (pg_temp.uid('S'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('V'), 1, pg_temp.role_id('viewer'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day');

-- Existing rules on QA must not interfere: park them for this test.
update public.deal_stage_rules set is_active = false where tenant_id = 1;

with d as (
  insert into public.deals (tenant_id, name, stage, sales_id, owner_id)
  values (1, 'Stage test villa', 'NEW', pg_temp.sale('S'), pg_temp.sale('S')) returning id
) insert into _vars select 'deal', id from d;
with d as (
  insert into public.deals (tenant_id, name, stage, sales_id, owner_id)
  values (1, 'Stage test hot deal', 'HOT', pg_temp.sale('S'), pg_temp.sale('S')) returning id
) insert into _vars select 'hot_deal', id from d;
with d as (
  insert into public.deals (tenant_id, name, stage, sales_id, owner_id)
  values (1, 'Stage test warm deal', 'WARM', pg_temp.sale('S'), pg_temp.sale('S')) returning id
) insert into _vars select 'warm_deal', id from d;

-- Runs `sql` as the user; returns the first column of the first row as text,
-- 'ok' when there is none, or the error.
create or replace function pg_temp.run_as(lbl text, sql text) returns text language plpgsql as $$
declare r text;
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
  begin
    execute sql into r;
    r := coalesce(r, 'ok');
  exception when others then
    r := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create or replace function pg_temp.move(lbl text, deal bigint, stage text) returns text language sql as $$
  select pg_temp.run_as(lbl, format('update public.deals set stage = %L where id = %s returning stage', stage, deal)) $$;

-- ===================== MANAGING RULES =====================
select is(pg_temp.run_as('A',
  'insert into public.deal_stage_rules (tenant_id, to_stage, required_fields) values (1, ''WON'', array[''quotation'', ''amount'', ''amount'']) returning id') ~ '^[0-9]+$',
  true, 'a company admin can add a stage rule');
select is((select required_fields from public.deal_stage_rules where tenant_id = 1 and to_stage = 'WON'), array['amount', 'quotation'],
  'required items are de-duplicated');
select alike(pg_temp.run_as('A',
  'insert into public.deal_stage_rules (tenant_id, to_stage, required_fields) values (1, ''LOST'', array[''salary'']) returning id'),
  'blocked: new row for relation "deal_stage_rules" violates check constraint%', 'only known items can be required');
select alike(pg_temp.run_as('S',
  'insert into public.deal_stage_rules (tenant_id, to_stage, required_fields) values (1, ''LOST'', array[''reason''])'),
  'blocked: new row violates row-level security%', 'a salesperson cannot add rules');
select is(pg_temp.run_as('S', 'select count(*) from public.deal_stage_rules'), '0', 'a salesperson cannot see the rules');
select alike(pg_temp.run_as('A',
  'insert into public.deal_stage_rules (tenant_id, to_stage, required_fields) values (2, ''WON'', array[''amount''])'),
  'blocked: new row violates row-level security%', 'a company admin cannot add rules for another company');
select is(pg_temp.run_as('X', 'select count(*) from public.deal_stage_rules where tenant_id = 1'), '0', 'another company cannot see the rules');
select alike(pg_temp.run_as('anon', 'select count(*) from public.deal_stage_rules'), 'blocked: permission denied%', 'anonymous visitors cannot read rules');
select is(pg_temp.run_as('A', 'update public.deal_stage_rules set to_stage = ''LOST'' where tenant_id = 1 and to_stage = ''WON'' returning to_stage'), 'WON',
  'a rule''s stage cannot be changed (delete and add instead)');

-- ===================== MOVING DEALS =====================
select is(pg_temp.move('S', pg_temp.v('deal'), 'INITIATED'), 'INITIATED', 'stages without a rule move as before');
select is(pg_temp.move('S', pg_temp.v('deal'), 'WON'), 'blocked: To move this deal to Won, add: Amount, Quotation',
  'a deal cannot enter Won without an amount and a quotation');
select is(pg_temp.run_as('S', format('select public.crm_deal_stage_check(%s, ''WON'')::text', pg_temp.v('deal'))), '{Amount,Quotation}',
  'the owner can ask what is missing before moving');
select is(pg_temp.run_as('S', format('update public.deals set amount = 250000 where id = %s returning amount', pg_temp.v('deal'))), '250000',
  'other details can still be edited');
select is(pg_temp.move('S', pg_temp.v('deal'), 'WON'), 'blocked: To move this deal to Won, add: Quotation', 'only the remaining item is listed');
insert into public.quotations (tenant_id, quote_number, client_name, deal_id, line_items)
  values (1, 'STAGE-TEST-1', 'Stage client', pg_temp.v('deal'), '[{"description": "Fit-out", "quantity": 1, "unit_price": 1000}]');
select is(pg_temp.move('S', pg_temp.v('deal'), 'WON'), 'WON', 'with an amount and a quotation the deal moves to Won');
select alike(pg_temp.run_as('S', format(
  'insert into public.deals (tenant_id, name, stage, sales_id, owner_id) values (1, %L, %L, %s, %s) returning id', 'Straight to won', 'WON', pg_temp.sale('S'), pg_temp.sale('S'))),
  'blocked: To move this deal to Won, add: Amount, Quotation', 'a deal cannot be created directly in Won without the details');

-- A rule added later does not lock deals already in that stage.
insert into public.deal_stage_rules (tenant_id, to_stage, required_fields) values (1, 'HOT', array['reason']);
select is(pg_temp.run_as('S', format('update public.deals set name = %L where id = %s returning name', 'Renamed hot deal', pg_temp.v('hot_deal'))), 'Renamed hot deal',
  'deals already in a stage can still be edited after a rule is added');
select is(pg_temp.move('S', pg_temp.v('warm_deal'), 'HOT'), 'blocked: To move this deal to Hot, add: Reason', 'a new rule applies on the next move');
update public.deal_stage_rules set is_active = false where tenant_id = 1 and to_stage = 'HOT';
select is(pg_temp.move('S', pg_temp.v('warm_deal'), 'HOT'), 'HOT', 'a paused rule does not block');

-- ===================== REFUSED CHECKS =====================
select alike(pg_temp.run_as('X', format('select public.crm_deal_stage_check(%s, ''WON'')::text', pg_temp.v('deal'))),
  'blocked: You cannot change this deal', 'someone from another company cannot check a deal');
select alike(pg_temp.run_as('V', format('select public.crm_deal_stage_check(%s, ''WON'')::text', pg_temp.v('deal'))),
  'blocked: You cannot change this deal', 'a viewer cannot check a deal');
select is(has_function_privilege('authenticated', 'public.crm_deal_missing_for_stage(public.deals, text)', 'execute'), false,
  'the internal check is not callable by users');

select * from finish();
ROLLBACK;
