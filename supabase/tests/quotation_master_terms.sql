-- Master quotation terms (migration 20261223180000). Creates throwaway users
-- and rolls everything back. pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _q(label text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _q, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- M: company admin in company 1. A, B: sales in company 1. D: sales in company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['M','A','B','D'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'terms-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'D' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label = 'M' then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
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
-- Runs a query returning one value as lbl.
create or replace function pg_temp.val(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql into outcome;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return coalesce(outcome, 'null');
end $$;
-- Creates a quotation as lbl in company 1 and stores its id under name.
create or replace function pg_temp.quote(lbl text, name text, milestones text, scope text default '[{"id":"s1","text":"Obtain DCD permit"}]')
returns text language plpgsql as $$
begin
  return pg_temp.try(lbl, format($q$
    with q as (
      insert into public.quotations (tenant_id, client_name, status, currency, line_items, payment_milestones, scope_items, exclusion_items)
      values (1, 'Terms test client', 'draft', 'AED',
              '[{"id":"l1","description":"Service charge","unit":"L.S.","quantity":1,"unit_price":35500}]',
              %L::jsonb, %L::jsonb, '[{"id":"e1","text":"Authority fees"}]')
      returning id)
    insert into _q select %L, id from q $q$, milestones, scope, name));
end $$;
create or replace function pg_temp.qid(name text) returns bigint language sql as $$ select id from _q where label = name $$;

-- Work on company 1 from a known state: its published version is the seed or
-- whatever QA already holds; drop any leftover draft (rolled back anyway).
delete from public.quotation_terms_versions where tenant_id = 1 and status = 'draft';

do $$
declare
  published_v integer;
  draft_id bigint;
  r text;
  half text := '[{"percentage":50,"description":"Advance upon order"},{"percentage":50,"description":"Balance on approval"}]';
begin
  select version into published_v from public.quotation_terms_versions where tenant_id = 1 and status = 'published';
  perform pg_temp.rec('company 1 has published master terms', 'true', (published_v is not null)::text);
  perform pg_temp.rec('published terms have clauses', 'true',
    ((select jsonb_array_length(clauses) from public.quotation_terms_versions where tenant_id = 1 and status = 'published') >= 1)::text);

  -- A quotation made now carries the published version.
  perform pg_temp.rec('sales creates a quotation', 'ok', pg_temp.quote('A', 'q1', half));
  perform pg_temp.rec('new quotation gets the published version', published_v::text,
    (select terms_snapshot->>'version' from public.quotations where id = pg_temp.qid('q1')));
  perform pg_temp.rec('new quotation links the published version', 'true',
    ((select terms_version_id from public.quotations where id = pg_temp.qid('q1')) =
     (select id from public.quotation_terms_versions where tenant_id = 1 and status = 'published'))::text);
  perform pg_temp.rec('scope and exclusions are saved', '1/1',
    (select jsonb_array_length(scope_items) || '/' || jsonb_array_length(exclusion_items) from public.quotations where id = pg_temp.qid('q1')));
  perform pg_temp.rec('50/50 milestones split the total', '18637.50',
    (select (payment_milestones->0->>'amount') from public.quotations where id = pg_temp.qid('q1')));

  -- Who may see and change the master.
  perform pg_temp.rec('sales reads the published terms', '1',
    pg_temp.val('A', 'select count(*) from public.quotation_terms_versions where tenant_id = 1 and status = ''published'''));
  perform pg_temp.rec('another company cannot read them', '0',
    pg_temp.val('D', 'select count(*) from public.quotation_terms_versions where tenant_id = 1'));
  r := pg_temp.try('A', 'insert into public.quotation_terms_versions (tenant_id, clauses) values (1, ''[{"id":"x","text":"Sales clause"}]'')');
  perform pg_temp.rec('sales cannot start a draft', 'blocked', split_part(r, ':', 1));
  r := pg_temp.try('D', 'insert into public.quotation_terms_versions (tenant_id, clauses) values (1, ''[{"id":"x","text":"Other company"}]'')');
  perform pg_temp.rec('another company cannot start a draft', 'blocked', split_part(r, ':', 1));
  r := pg_temp.try('M', 'insert into public.quotation_terms_versions (tenant_id, clauses, status) values (1, ''[{"id":"x","text":"Sneaky"}]'', ''published'')');
  perform pg_temp.rec('nobody inserts a published version directly', 'blocked', split_part(r, ':', 1));

  perform pg_temp.rec('company admin starts a draft', 'ok', pg_temp.try('M',
    'insert into public.quotation_terms_versions (tenant_id, introduction, preamble, clauses, closing, change_note)
     values (1, ''Intro v-next'', ''Preamble'', ''[{"id":"c1","text":"First clause"},{"id":"c2","text":"Second clause","items":["a","b"]}]'', ''Closing'', ''Test change'')'));
  select id into draft_id from public.quotation_terms_versions where tenant_id = 1 and status = 'draft';
  perform pg_temp.rec('draft gets the next version number', (published_v + 1)::text,
    (select version::text from public.quotation_terms_versions where id = draft_id));
  perform pg_temp.rec('sales cannot see the draft', '0',
    pg_temp.val('A', format('select count(*) from public.quotation_terms_versions where id = %s', draft_id)));
  perform pg_temp.rec('only one draft per company', 'blocked', split_part(pg_temp.try('M',
    'insert into public.quotation_terms_versions (tenant_id, clauses) values (1, ''[{"id":"x","text":"Second draft"}]'')'), ':', 1));
  perform pg_temp.rec('empty clause text is refused', 'blocked', split_part(pg_temp.try('M',
    format('update public.quotation_terms_versions set clauses = ''[{"id":"x","text":"  "}]'' where id = %s', draft_id)), ':', 1));
  perform pg_temp.rec('company admin edits the draft', 'ok', pg_temp.try('M',
    format('update public.quotation_terms_versions set closing = ''Closing edited'' where id = %s', draft_id)));
  perform pg_temp.rec('status cannot be set directly', 'blocked', split_part(pg_temp.try('M',
    format('update public.quotation_terms_versions set status = ''published'' where id = %s', draft_id)), ':', 1));

  -- Published versions are frozen, for everyone.
  perform pg_temp.try('M', 'update public.quotation_terms_versions set closing = ''Changed'' where tenant_id = 1 and status = ''published''');
  perform pg_temp.rec('published version is unchanged after an edit attempt', 'false',
    ((select closing from public.quotation_terms_versions where tenant_id = 1 and status = 'published') = 'Changed')::text);
  perform pg_temp.try('M', 'delete from public.quotation_terms_versions where tenant_id = 1 and status = ''published''');
  perform pg_temp.rec('published version cannot be deleted', '1',
    (select count(*)::text from public.quotation_terms_versions where tenant_id = 1 and status = 'published'));

  -- Publishing.
  perform pg_temp.rec('sales cannot publish', 'blocked', split_part(pg_temp.try('A',
    format('select public.crm_publish_quotation_terms(%s)', draft_id)), ':', 1));
  perform pg_temp.rec('another company cannot publish', 'blocked', split_part(pg_temp.try('D',
    format('select public.crm_publish_quotation_terms(%s)', draft_id)), ':', 1));
  perform pg_temp.rec('company admin publishes', 'ok', pg_temp.try('M',
    format('select public.crm_publish_quotation_terms(%s)', draft_id)));
  perform pg_temp.rec('the draft is now the published version', 'published',
    (select status from public.quotation_terms_versions where id = draft_id));
  perform pg_temp.rec('the previous version is archived', 'archived',
    (select status from public.quotation_terms_versions where tenant_id = 1 and version = published_v));
  perform pg_temp.rec('publishing is audited', '1',
    (select count(*)::text from public.user_access_audit_events
      where action = 'quotation_terms.published' and actor_user_id = pg_temp.uid('M')));
  perform pg_temp.rec('a published version cannot be published again', 'blocked', split_part(pg_temp.try('M',
    format('select public.crm_publish_quotation_terms(%s)', draft_id)), ':', 1));

  -- Quotations keep their own terms; new ones get the new version.
  perform pg_temp.rec('older quotation keeps its terms', published_v::text,
    (select terms_snapshot->>'version' from public.quotations where id = pg_temp.qid('q1')));
  perform pg_temp.rec('editing a quotation is allowed', 'ok', pg_temp.try('A',
    format('update public.quotations set notes = ''Edited'', terms_snapshot = ''{"version":999}'', terms_version_id = null where id = %s', pg_temp.qid('q1'))));
  perform pg_temp.rec('editing never changes its terms', published_v::text,
    (select terms_snapshot->>'version' from public.quotations where id = pg_temp.qid('q1')));
  perform pg_temp.rec('editing never unlinks its terms version', 'false',
    ((select terms_version_id from public.quotations where id = pg_temp.qid('q1')) is null)::text);
  perform pg_temp.rec('a new quotation gets the new version', 'ok', pg_temp.quote('B', 'q2', half));
  perform pg_temp.rec('new quotation carries the newly published terms', (published_v + 1)::text,
    (select terms_snapshot->>'version' from public.quotations where id = pg_temp.qid('q2')));
  perform pg_temp.rec('snapshot holds the published closing text', 'Closing edited',
    (select terms_snapshot->>'closing' from public.quotations where id = pg_temp.qid('q2')));
  perform pg_temp.rec('a browser-sent snapshot is ignored', 'ok', pg_temp.try('A',
    $i$with q as (insert into public.quotations (tenant_id, client_name, status, currency, line_items, payment_milestones, terms_snapshot)
       values (1, 'Terms test client', 'draft', 'AED', '[{"id":"l1","description":"Fee","unit":"L.S.","quantity":1,"unit_price":100}]', '[]', '{"version":999,"clauses":[]}') returning id)
       insert into _q select 'q3', id from q$i$));
  perform pg_temp.rec('server snapshot wins over the browser', (published_v + 1)::text,
    (select terms_snapshot->>'version' from public.quotations where id = pg_temp.qid('q3')));
  perform pg_temp.rec('each quotation keeps its own scope', 'Obtain DCD permit|0',
    (select (select scope_items->0->>'text' from public.quotations where id = pg_temp.qid('q1')) || '|' ||
            (select jsonb_array_length(scope_items) from public.quotations where id = pg_temp.qid('q3'))));

  -- Payment schedule rules.
  perform pg_temp.rec('percentages must add up to 100', 'blocked', split_part(pg_temp.quote('A', 'bad1',
    '[{"percentage":60,"description":"Advance"},{"percentage":30,"description":"Balance"}]'), ':', 1));
  perform pg_temp.rec('fixed advance plus percentages', 'ok', pg_temp.quote('A', 'mix',
    '[{"type":"fixed","fixed_amount":5000,"description":"Advance"},{"percentage":50,"description":"On approval"},{"percentage":50,"description":"On completion","due_date":"2027-01-31"}]'));
  perform pg_temp.rec('percentages split what remains after fixed amounts', '5000.00|16137.50',
    (select (payment_milestones->0->>'amount') || '|' || (payment_milestones->1->>'amount') from public.quotations where id = pg_temp.qid('mix')));
  perform pg_temp.rec('fixed amounts cannot exceed the total', 'blocked', split_part(pg_temp.quote('A', 'bad2',
    '[{"type":"fixed","fixed_amount":99999,"description":"Too much"}]'), ':', 1));
  perform pg_temp.rec('fixed-only schedule must equal the total', 'blocked', split_part(pg_temp.quote('A', 'bad3',
    '[{"type":"fixed","fixed_amount":100,"description":"Part"}]'), ':', 1));
  perform pg_temp.rec('fixed-only schedule equal to the total', 'ok', pg_temp.quote('A', 'fixed',
    '[{"type":"fixed","fixed_amount":30000,"description":"Advance"},{"type":"fixed","fixed_amount":7275,"description":"Balance"}]'));
  perform pg_temp.rec('a bad due date is refused', 'blocked', split_part(pg_temp.quote('A', 'bad4',
    '[{"percentage":100,"description":"All","due_date":"not-a-date"}]'), ':', 1));
  perform pg_temp.rec('empty scope item is refused', 'blocked', split_part(pg_temp.quote('A', 'bad5', half, '[{"id":"s1","text":" "}]'), ':', 1));

  -- Restore an earlier version into the draft.
  perform pg_temp.rec('sales cannot restore', 'blocked', split_part(pg_temp.try('A',
    format('select public.crm_restore_quotation_terms((select id from public.quotation_terms_versions where tenant_id = 1 and version = %s))', published_v)), ':', 1));
  perform pg_temp.rec('company admin restores an earlier version', 'ok', pg_temp.try('M',
    format('select public.crm_restore_quotation_terms((select id from public.quotation_terms_versions where tenant_id = 1 and version = %s))', published_v)));
  perform pg_temp.rec('restored text lands in a new draft', 'true', (
    (select clauses from public.quotation_terms_versions where tenant_id = 1 and status = 'draft') =
    (select clauses from public.quotation_terms_versions where tenant_id = 1 and version = published_v))::text);
  perform pg_temp.rec('the live version is untouched by a restore', (published_v + 1)::text,
    (select version::text from public.quotation_terms_versions where tenant_id = 1 and status = 'published'));
  perform pg_temp.rec('company admin can discard the draft', 'ok', pg_temp.try('M',
    'delete from public.quotation_terms_versions where tenant_id = 1 and status = ''draft'''));

  -- Suggestions.
  perform pg_temp.rec('sales saves a suggestion', 'ok', pg_temp.try('A',
    'insert into public.quotation_snippets (tenant_id, kind, text) values (1, ''exclusion'', ''Legal translation fees'')'));
  perform pg_temp.rec('colleague sees the suggestion', '1',
    pg_temp.val('B', 'select count(*) from public.quotation_snippets where tenant_id = 1 and text = ''Legal translation fees'''));
  perform pg_temp.rec('another company does not', '0',
    pg_temp.val('D', 'select count(*) from public.quotation_snippets where tenant_id = 1'));
  perform pg_temp.try('B', 'delete from public.quotation_snippets where text = ''Legal translation fees''');
  perform pg_temp.rec('a colleague cannot delete someone else''s suggestion', '1',
    (select count(*)::text from public.quotation_snippets where tenant_id = 1 and text = 'Legal translation fees'));
  perform pg_temp.rec('suggestions cannot be saved for another company', 'blocked', split_part(pg_temp.try('D',
    'insert into public.quotation_snippets (tenant_id, kind, text) values (1, ''scope'', ''Intruder'')'), ':', 1));
end $$;

-- One TAP line per recorded check.
select is(actual, expected, check_name) from _out order by n;

select * from finish();
ROLLBACK;
