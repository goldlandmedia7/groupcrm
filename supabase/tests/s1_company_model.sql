-- pgTAP: company model. Atomic's "companies" table was renamed to
-- "organizations" (client organisations); the operating companies live in
-- "tenants". Contacts keep the column name company_id, but its foreign key now
-- points at organizations.
--
-- The previous version of this file only printed counts with expectations in
-- comments, so it could not fail; it also checked has_role / auth_company_ids,
-- helpers that no longer exist (access checks are crm_has_permission & co.,
-- covered by user_access_management.sql). Assertions below match the QA schema
-- as inspected on 2026-12-18.
begin;

select plan(8);

select has_table('public', 'organizations', 'client organisations table exists');
select has_table('public', 'tenants', 'operating companies table exists');
select ok(
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations'
      and column_name in ('id', 'name', 'sector', 'size', 'sales_id')) = 5,
  'organizations keeps the Atomic company columns'
);
select has_table('public', 'departments', 'departments table exists');
select has_column('public', 'contacts', 'tenant_id', 'contacts belong to an operating company');
select fk_ok(
  'public', 'contacts', 'company_id',
  'public', 'organizations', 'id',
  'contacts.company_id references organizations'
);
select ok(
  not exists (
    select 1 from pg_constraint
    where conrelid = 'public.contacts'::regclass and conname = 'contacts_company_id_fkey'
  ),
  'the old contacts -> companies foreign key is gone'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.organizations'::regclass),
  'organizations has row level security enabled'
);

select * from finish();
rollback;
