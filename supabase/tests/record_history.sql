-- Change history for projects, leads, quotations and invoices
-- (migration 20261223100000). Creates throwaway users and records and rolls
-- everything back. pgTAP output; runs under `supabase test db` (pg_prove).
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid, sid bigint) on commit drop;
create temp table _rec(kind text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _rec, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- M: company admin. O: sales, owns the records. S: sales, another member.
-- X: sales in another company.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['M','O','S','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'record-history-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'History'), false, now(), now(), now());
    insert into _ids values (lbl, u, null);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
update _ids set sid = s.id from public.sales s where s.user_id = _ids.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label = 'M' then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.sid(lbl text) returns bigint language sql as $$ select sid from _ids where label = lbl $$;
create or replace function pg_temp.rid(k text) returns bigint language sql as $$ select id from _rec where kind = k $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
-- Runs a statement as a user: 'ok', or 'blocked: <reason>'.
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
-- Runs a counting query as a user.
create or replace function pg_temp.n(lbl text, sql text) returns bigint language plpgsql as $$
declare r bigint;
begin
  perform pg_temp.act(lbl);
  execute sql into r;
  perform pg_temp.done();
  return r;
end $$;
-- 'unchanged' when a write as the user touches no rows or is refused.
create or replace function pg_temp.changes_nothing(lbl text, sql text) returns text language plpgsql as $$
declare r bigint;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql into r;
  exception when others then r := 0;
  end;
  perform pg_temp.done();
  return case when r = 0 then 'unchanged' else r || ' rows changed' end;
end $$;
-- The latest event for a record, read as the superuser.
create or replace function pg_temp.last_event(_like text, _key text, _record bigint) returns jsonb language sql as $$
  select jsonb_build_object('action', e.action, 'actor', e.actor_user_id, 'details', e.details)
  from public.user_access_audit_events e
  where e.action like _like and e.details ->> _key = _record::text
  order by e.id desc limit 1 $$;
create or replace function pg_temp.count_events(_like text, _key text, _record bigint) returns bigint language sql as $$
  select count(*) from public.user_access_audit_events e
  where e.action like _like and e.details ->> _key = _record::text $$;

-- The company admin creates and edits one record of each kind.
do $$
declare
  lead_id bigint; project_id bigint; quote_id bigint; invoice_id bigint;
  before_count bigint;
  e jsonb;
begin
  perform pg_temp.act('M');
  insert into public.deals (tenant_id, name, stage, sales_id, amount)
  values (1, 'History test villa', 'NEW', pg_temp.sid('O'), 5000) returning id into lead_id;
  insert into public.projects (tenant_id, name, milestones)
  values (1, 'History test fit-out', jsonb_build_array(
    jsonb_build_object('id', 'm1', 'title', 'Site survey', 'completed', false)))
  returning id into project_id;
  insert into public.quotations (tenant_id, quote_number, client_name, deal_id, line_items)
  values (1, 'QT-HIST-1', 'Test Client', lead_id,
          '[{"description":"Survey","quantity":1,"unit_price":100}]'::jsonb)
  returning id into quote_id;
  insert into public.invoices (tenant_id, invoice_number, client_name, project_id, gross_amount)
  values (1, 'INV-HIST-1', 'Test Client', project_id, 1000) returning id into invoice_id;
  perform pg_temp.done();
  insert into _rec values ('lead', lead_id), ('project', project_id), ('quotation', quote_id), ('invoice', invoice_id);

  -- The sales owner is the project's engineer, so record scope lets them see it.
  update public.projects set engineer_id = pg_temp.sid('O') where id = project_id;

  e := pg_temp.last_event('lead.%', 'deal_id', lead_id);
  perform pg_temp.rec('creating a lead is recorded', 'lead.created', e ->> 'action');
  perform pg_temp.rec('the lead event names who did it', pg_temp.uid('M')::text, e ->> 'actor');
  perform pg_temp.rec('the lead event carries its name', 'History test villa', e #>> '{details,label}');
  perform pg_temp.rec('creating a quotation is recorded', '1', pg_temp.count_events('quotation.created', 'quotation_id', quote_id)::text);
  perform pg_temp.rec('creating an invoice is recorded', '1', pg_temp.count_events('invoice.created', 'invoice_id', invoice_id)::text);

  -- Edits record the old and new values.
  perform pg_temp.act('M');
  update public.deals set stage = 'QUALIFIED', amount = 7500 where id = lead_id;
  perform pg_temp.done();
  e := pg_temp.last_event('lead.%', 'deal_id', lead_id);
  perform pg_temp.rec('a lead edit is recorded', 'lead.updated', e ->> 'action');
  perform pg_temp.rec('the old stage is kept', 'NEW', e #>> '{details,changes,stage,from}');
  perform pg_temp.rec('the new stage is kept', 'QUALIFIED', e #>> '{details,changes,stage,to}');
  perform pg_temp.rec('the new amount is kept', '7500', e #>> '{details,changes,amount,to}');

  -- Moving a lead on the board (index only) is not a change worth logging.
  before_count := pg_temp.count_events('lead.%', 'deal_id', lead_id);
  perform pg_temp.act('M');
  update public.deals set index = coalesce(index, 0) + 1 where id = lead_id;
  perform pg_temp.done();
  perform pg_temp.rec('reordering a lead adds no event', before_count::text,
    pg_temp.count_events('lead.%', 'deal_id', lead_id)::text);

  -- Project lists: an added milestone and a ticked one.
  perform pg_temp.act('M');
  update public.projects set milestones = jsonb_build_array(
    jsonb_build_object('id', 'm1', 'title', 'Site survey', 'completed', true),
    jsonb_build_object('id', 'm2', 'title', 'Submit drawings', 'completed', false))
  where id = project_id;
  perform pg_temp.done();
  e := pg_temp.last_event('project.updated', 'project_id', project_id);
  perform pg_temp.rec('an added milestone is named', '["Submit drawings"]',
    (e #> '{details,changes,milestones,list,added}')::text);
  perform pg_temp.rec('a ticked milestone is named', 'Site survey',
    e #>> '{details,changes,milestones,list,changed,0,item}');
  perform pg_temp.rec('a ticked milestone shows the new value', 'true',
    e #>> '{details,changes,milestones,list,changed,0,to}');

  -- Quotation line items are flagged, not copied; the status keeps both values.
  perform pg_temp.act('M');
  update public.quotations
     set status = 'sent',
         line_items = '[{"description":"Drawings","quantity":2,"unit_price":100}]'::jsonb,
         notes = repeat('n', 1500)
   where id = quote_id;
  perform pg_temp.done();
  e := pg_temp.last_event('quotation.updated', 'quotation_id', quote_id);
  perform pg_temp.rec('a quotation status change keeps both values', 'draft -> sent',
    (e #>> '{details,changes,status,from}') || ' -> ' || (e #>> '{details,changes,status,to}'));
  perform pg_temp.rec('changed line items are flagged', 'true',
    e #>> '{details,changes,line_items,changed}');
  perform pg_temp.rec('long text is cut to 1000 characters', '1001',
    length(e #>> '{details,changes,notes,to}')::text);

  perform pg_temp.act('M');
  update public.invoices set due_date = date '2027-02-15' where id = invoice_id;
  perform pg_temp.done();
  e := pg_temp.last_event('invoice.updated', 'invoice_id', invoice_id);
  perform pg_temp.rec('an invoice due date change is recorded', '2027-02-15',
    e #>> '{details,changes,due_date,to}');

  -- Changes made by the system (no signed-in person) are not logged.
  before_count := pg_temp.count_events('lead.%', 'deal_id', lead_id);
  update public.deals set name = 'History test villa (system)' where id = lead_id;
  perform pg_temp.rec('a system change adds no event', before_count::text,
    pg_temp.count_events('lead.%', 'deal_id', lead_id)::text);
end $$;

-- Who can read the history: exactly the people who can open the record.
do $$
declare
  lbl text;
  k text;
  tbl text;
  key text;
  prefix text;
  sees_record bigint;
  sees_history bigint;
begin
  foreach lbl in array array['M','O','S','X'] loop
    foreach k in array array['lead','project','quotation','invoice'] loop
      tbl := case k when 'lead' then 'deals' when 'project' then 'projects'
                    when 'quotation' then 'quotations' else 'invoices' end;
      key := case k when 'lead' then 'deal_id' else k || '_id' end;
      prefix := case k when 'project' then 'project%' else k || '.%' end;
      sees_record := pg_temp.n(lbl, format('select count(*) from public.%I where id = %s', tbl, pg_temp.rid(k)));
      sees_history := pg_temp.n(lbl, format(
        'select count(*) from public.user_access_audit_events where action like %L and details ->> %L = %L',
        prefix, key, pg_temp.rid(k)::text));
      perform pg_temp.rec(format('%s sees the %s history only if they see the %s', lbl, k, k),
        (sees_record > 0)::text, (sees_history > 0)::text);
    end loop;
  end loop;

  perform pg_temp.rec('the company admin sees the lead', '1',
    pg_temp.n('M', format('select count(*) from public.deals where id = %s', pg_temp.rid('lead')))::text);
  perform pg_temp.rec('the lead owner sees the lead history', 'true',
    (pg_temp.n('O', format('select count(*) from public.user_access_audit_events where action like ''lead.%%'' and details ->> ''deal_id'' = %L', pg_temp.rid('lead')::text)) > 0)::text);
  perform pg_temp.rec('another company sees none of it', '0',
    pg_temp.n('X', format(
      'select count(*) from public.user_access_audit_events where details ->> ''deal_id'' = %L or details ->> ''project_id'' = %L',
      pg_temp.rid('lead')::text, pg_temp.rid('project')::text))::text);
  perform pg_temp.rec('sales staff still cannot read other audit events', '0',
    pg_temp.n('S', 'select count(*) from public.user_access_audit_events
                    where action not like ''project%'' and action not like ''lead.%''
                      and action not like ''quotation.%'' and action not like ''invoice.%''')::text);
  perform pg_temp.rec('a user cannot write to the history', 'blocked',
    split_part(pg_temp.try('O', format(
      'insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details) values (%L, 1, ''lead.updated'', ''{}'')',
      pg_temp.uid('O'))), ':', 1));
  perform pg_temp.rec('a user cannot rewrite the history', 'unchanged',
    pg_temp.changes_nothing('O', 'with x as (update public.user_access_audit_events set details = ''{}'' where action like ''lead.%'' returning 1) select count(*) from x'));
  perform pg_temp.rec('a user cannot delete the history', 'unchanged',
    pg_temp.changes_nothing('O', 'with x as (delete from public.user_access_audit_events where action like ''lead.%'' returning 1) select count(*) from x'));
end $$;

select ok(expected is not distinct from actual,
          check_name || ' (expected ' || coalesce(expected, 'null') || ', got ' || coalesce(actual, 'null') || ')')
from _out order by n;

select * from finish();
ROLLBACK;
