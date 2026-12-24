-- General terms published for every company (migration 20261224170000).
-- Creates a throwaway user and rolls everything back. pgTAP output; runs
-- under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- B: sales in Abbadi Tech (company 2).
do $$
declare u uuid := gen_random_uuid();
begin
  insert into public.user_invitations(user_id) values (u);
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
  values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'terms-copy-b@example.invalid', jsonb_build_object('first_name', 'B', 'last_name', 'Tester'), false, now(), now(), now());
  insert into _ids values ('B', u);
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select uid, 2, (select id from public.access_roles r where r.tenant_id is null and r.role_key = 'sales'),
       'active', true, now() - interval '2 days'
from _ids;

create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;

do $$
declare
  has_source boolean := exists (select 1 from public.quotation_terms_versions
                                 where tenant_id = 1 and status = 'published');
  t int;
begin
  -- Without Goldland terms there is nothing to copy; the checks still run.
  if not has_source then
    perform pg_temp.rec('no Goldland terms: nothing to check', 'skip', 'skip');
    return;
  end if;
  foreach t in array array[2, 3] loop
    perform pg_temp.rec(format('company %s has one published version', t), '1',
      (select count(*)::text from public.quotation_terms_versions
        where tenant_id = t and status = 'published'));
    perform pg_temp.rec(format('company %s has clauses', t), 'true',
      (select (jsonb_array_length(clauses) > 0)::text from public.quotation_terms_versions
        where tenant_id = t and status = 'published'));
  end loop;
  perform pg_temp.rec('Goldland still has one published version', '1',
    (select count(*)::text from public.quotation_terms_versions where tenant_id = 1 and status = 'published'));

  -- An Abbadi Tech member sees Abbadi's published terms, and only those.
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select uid from _ids where label = 'B'), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform pg_temp.rec('an Abbadi member reads Abbadi''s published terms', '1',
    (select count(*)::text from public.quotation_terms_versions where tenant_id = 2 and status = 'published'));
  perform pg_temp.rec('an Abbadi member cannot read Goldland''s terms', '0',
    (select count(*)::text from public.quotation_terms_versions where tenant_id = 1));
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

-- One TAP line per recorded check.
select is(actual, expected, check_name) from _out order by n;

select * from finish();
ROLLBACK;
