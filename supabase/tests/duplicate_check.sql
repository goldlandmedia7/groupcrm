-- Duplicate check (migration 20261219120000_duplicate_check): same phone or
-- email on a lead or contact of the caller's company. Details only for records
-- the caller may open; others only as "exists"; nothing for viewers, other
-- companies or anonymous callers. Throwaway users, rolled back. pgTAP output;
-- runs under `supabase test db`.
BEGIN;

select plan(21);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon;

-- A: Company Admin of Goldland, S: Sales in Goldland (owns the records),
-- T: another Sales in Goldland, V: Viewer in Goldland, X: Sales in Abbadi Tech.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','S','T','V','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'dup-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Dup'), false, now(), now(), now());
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
       (pg_temp.uid('T'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('V'), 1, pg_temp.role_id('viewer'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day');

-- A Goldland lead and contact owned by S with the same buyer, written differently,
-- plus an archived lead with the same number (must be ignored).
with l as (
  insert into public.leads (tenant_id, title, stage, owner_id, normalized_phone, normalized_email, source)
  values (1, 'Dup test villa lead', 'NEW', pg_temp.sale('S'), '+971 50 123 4567', 'Buyer@Example.com', 'manual') returning id
) insert into _vars select 'lead', id from l;
update public.leads set created_by = pg_temp.uid('S') where id = pg_temp.v('lead');
with l as (
  insert into public.leads (tenant_id, title, stage, owner_id, normalized_phone, source, archived_at)
  values (1, 'Dup test archived lead', 'NEW', pg_temp.sale('S'), '0501234567', 'manual', now()) returning id
) insert into _vars select 'archived', id from l;
with c as (
  insert into public.contacts (tenant_id, first_name, last_name, sales_id, phone_jsonb, email_jsonb)
  values (1, 'Dup', 'Buyer', pg_temp.sale('S'),
          '[{"number": "050-123-4567", "type": "Work"}]', '[{"email": "buyer@example.com", "type": "Work"}]') returning id
) insert into _vars select 'contact', id from c;

-- Calls the lookup as the given user (or anon); returns the rows as jsonb,
-- or the error text.
create or replace function pg_temp.dups(lbl text, tenant bigint, phone text, email text,
                                        ex_type text default null, ex_id bigint default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
  begin
    select coalesce(jsonb_agg(to_jsonb(d) order by d.record_type), '[]'::jsonb) into r
    from public.crm_find_duplicates(tenant, phone, email, ex_type, ex_id) d;
  exception when others then
    r := to_jsonb('blocked: ' || sqlerrm);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

-- ===================== PHONE FORMATS =====================
select is(
  array[public.crm_normalize_phone('+971 50 123 4567'), public.crm_normalize_phone('00971501234567'),
        public.crm_normalize_phone('050-123-4567'), public.crm_normalize_phone('501234567')],
  array['971501234567','971501234567','971501234567','971501234567'],
  'every way of writing a UAE mobile gives the same number');
select is(public.crm_normalize_phone('1234'), null, 'a number that is too short is ignored');
select is(public.crm_contact_phone_keys('[{"number": "+971 4 123 4567"}, {"number": ""}]'::jsonb),
  array['97141234567'], 'contact phone lists are normalised and blanks dropped');

-- ===================== WHO CAN OPEN THE MATCHES =====================
select is(jsonb_array_length(pg_temp.dups('A', 1, '0501234567', null)), 2,
  'an admin typing 050... finds the lead and the contact (not the archived lead)');
select is(pg_temp.dups('A', 1, '0501234567', null) -> 1 ->> 'label', 'Dup test villa lead',
  'the admin sees the lead''s title');
select is(pg_temp.dups('A', 1, '0501234567', null) -> 1 ->> 'owner_name', 'S Dup',
  'the admin sees who owns the lead');
select is(pg_temp.dups('A', 1, '0501234567', null) -> 0 ->> 'record_id', pg_temp.v('contact')::text,
  'the admin gets the contact id to open it');
select is(pg_temp.dups('S', 1, '+971501234567', null) @> '[{"can_open": true}, {"can_open": true}]'::jsonb
          and not (pg_temp.dups('S', 1, '+971501234567', null) @> '[{"can_open": false}]'::jsonb), true,
  'the owner can open both matches');

-- T has the same role as S but does not own these records.
select is(jsonb_array_length(pg_temp.dups('T', 1, '501234567', null)), 2,
  'another salesperson is told that two records exist');
select is(pg_temp.dups('T', 1, '501234567', null),
  '[{"label": null, "can_open": false, "owner_name": null, "record_id": null, "tenant_id": 1, "matched_on": "phone", "record_type": "contact"},
    {"label": null, "can_open": false, "owner_name": null, "record_id": null, "tenant_id": 1, "matched_on": "phone", "record_type": "lead"}]'::jsonb,
  'but never their name, owner or id');

-- ===================== EMAIL =====================
select is(pg_temp.dups('A', 1, null, '  BUYER@example.COM ') @> '[{"matched_on": "email", "record_type": "lead"}, {"matched_on": "email", "record_type": "contact"}]'::jsonb, true,
  'emails match whatever the case and spaces');
select is(jsonb_array_length(pg_temp.dups('A', 1, null, 'not-an-email')), 0, 'an incomplete email is not looked up');
select is(jsonb_array_length(pg_temp.dups('A', 1, null, null)), 0, 'nothing to look up returns nothing');

-- ===================== EXCLUDING THE RECORD BEING EDITED =====================
select is(pg_temp.dups('A', 1, '0501234567', null, 'contact', pg_temp.v('contact')) -> 0 ->> 'record_type', 'lead',
  'the record being edited is not reported as its own duplicate');
select is(jsonb_array_length(pg_temp.dups('A', 1, '0501234567', null, 'contact', pg_temp.v('contact'))), 1,
  'only the other record remains');

-- ===================== REFUSED =====================
select is(jsonb_array_length(pg_temp.dups('V', 1, '0501234567', null)), 0, 'a viewer (cannot add records) gets nothing');
select is(jsonb_array_length(pg_temp.dups('X', 1, '0501234567', null)), 0, 'someone from another company gets nothing for that company');
select is(jsonb_array_length(pg_temp.dups('X', null, '0501234567', null)), 0, 'nor by searching all their companies');
select alike(pg_temp.dups('anon', 1, '0501234567', null) #>> '{}', 'blocked: permission denied%', 'anonymous visitors cannot call the lookup');

-- ===================== FUNCTION HARDENING =====================
select is((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
           where oid = 'public.crm_find_duplicates(bigint,text,text,text,bigint)'::regprocedure), true,
  'the lookup is security definer with an empty search path');
select is((select has_function_privilege('anon', 'public.crm_find_duplicates(bigint,text,text,text,bigint)', 'execute')), false,
  'anon has no execute right on the lookup');

select * from finish();
ROLLBACK;
