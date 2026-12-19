-- Duplicate check for leads and contacts (Zoho-style "already exists").
--
-- While someone adds a lead or a contact, the app asks whether the phone or
-- email is already on a lead or contact of the same company. Phone numbers are
-- compared in one canonical form, so "+971 50 123 4567", "00971501234567",
-- "050 123 4567" and "501234567" are the same number.
--
-- Who sees what:
-- * only signed-in people who may create leads or contacts in that company can
--   ask (viewers and other companies get nothing; anonymous callers are refused);
-- * a match the caller may open comes back with its name, owner and id;
-- * a match outside the caller's record scope comes back only as "exists"
--   (type and matched field), never its id, name or owner.
-- Nothing is blocked: the person can still save, the warning is advisory.

-- ---------------------------------------------------------------------------
-- Canonical forms
-- ---------------------------------------------------------------------------

create or replace function public.crm_normalize_phone(_phone text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  with digits as (
    select regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g') as v
  ), intl as (
    select case when v like '00%' then substr(v, 3) else v end as v from digits
  )
  select case
    when length(v) < 7 or length(v) > 15 then null
    -- UAE local numbers: 05x / 04x ... with the trunk 0
    when v ~ '^0[1-9][0-9]{7,8}$' then '971' || substr(v, 2)
    -- UAE mobile typed without the trunk 0
    when v ~ '^5[0-9]{8}$' then '971' || v
    else v
  end
  from intl
$$;

comment on function public.crm_normalize_phone(text) is
  'Canonical digits-only phone number (UAE local forms get the 971 prefix); null when too short or too long.';

create or replace function public.crm_contact_phone_keys(_phones jsonb)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct k) filter (where k is not null), '{}'::text[])
  from (
    select public.crm_normalize_phone(e ->> 'number') as k
    from jsonb_array_elements(
      case when jsonb_typeof(_phones) = 'array' then _phones else '[]'::jsonb end
    ) as e
  ) s
$$;

create or replace function public.crm_contact_email_keys(_emails jsonb)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct k) filter (where k is not null), '{}'::text[])
  from (
    select nullif(lower(btrim(e ->> 'email')), '') as k
    from jsonb_array_elements(
      case when jsonb_typeof(_emails) = 'array' then _emails else '[]'::jsonb end
    ) as e
  ) s
$$;

revoke all on function public.crm_normalize_phone(text) from public, anon;
revoke all on function public.crm_contact_phone_keys(jsonb) from public, anon;
revoke all on function public.crm_contact_email_keys(jsonb) from public, anon;
grant execute on function public.crm_normalize_phone(text) to authenticated, service_role;
grant execute on function public.crm_contact_phone_keys(jsonb) to authenticated, service_role;
grant execute on function public.crm_contact_email_keys(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Indexes for the lookups
-- ---------------------------------------------------------------------------

create index if not exists leads_tenant_phone_key_idx
  on public.leads (tenant_id, public.crm_normalize_phone(normalized_phone::text))
  where normalized_phone is not null;

create index if not exists leads_tenant_email_key_idx
  on public.leads (tenant_id, lower(btrim(normalized_email::text)))
  where normalized_email is not null;

create index if not exists contacts_phone_keys_idx
  on public.contacts using gin (public.crm_contact_phone_keys(phone_jsonb));

create index if not exists contacts_email_keys_idx
  on public.contacts using gin (public.crm_contact_email_keys(email_jsonb));

-- ---------------------------------------------------------------------------
-- The lookup
-- ---------------------------------------------------------------------------

create or replace function public.crm_find_duplicates(
  _tenant_id bigint,
  _phone text default null,
  _email text default null,
  _exclude_type text default null,
  _exclude_id bigint default null
)
returns table (
  record_type text,
  record_id bigint,
  tenant_id bigint,
  label text,
  owner_name text,
  matched_on text,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  phone_key text := public.crm_normalize_phone(_phone);
  email_key text := nullif(lower(btrim(coalesce(_email, ''))), '');
begin
  if caller is null then
    raise exception 'Sign in to check for duplicates' using errcode = '42501';
  end if;
  if email_key is not null and email_key !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    email_key := null;
  end if;
  if phone_key is null and email_key is null then
    return;
  end if;

  return query
  with allowed as (
    -- Companies where the caller may add leads or contacts.
    select t.id
    from public.tenants t
    where (_tenant_id is null or t.id = _tenant_id)
      and (public.crm_has_permission(caller, 'leads.create', t.id)
           or public.crm_has_permission(caller, 'contacts.create', t.id))
  ), matches as (
    select 'lead'::text as rt,
           l.id as rid,
           l.tenant_id as tid,
           l.title as lbl,
           l.owner_id as owner_sale,
           case when phone_key is not null
                 and public.crm_normalize_phone(l.normalized_phone::text) = phone_key
                then 'phone' else 'email' end as mo,
           public.crm_can_access_record(
             array['leads.list', 'leads.show', 'leads.view'], l.tenant_id,
             array[public.crm_sale_uid(l.owner_id), l.created_by]) as vis
    from public.leads l
    join allowed a on a.id = l.tenant_id
    where l.archived_at is null
      and ((phone_key is not null and l.normalized_phone is not null
            and public.crm_normalize_phone(l.normalized_phone::text) = phone_key)
        or (email_key is not null and l.normalized_email is not null
            and lower(btrim(l.normalized_email::text)) = email_key))
      and not coalesce(_exclude_type = 'lead' and l.id = _exclude_id, false)
    union all
    select 'contact'::text,
           c.id,
           c.tenant_id,
           nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''),
           c.sales_id,
           case when phone_key is not null
                 and public.crm_contact_phone_keys(c.phone_jsonb) @> array[phone_key]
                then 'phone' else 'email' end,
           public.crm_can_access_record(
             array['contacts.list', 'contacts.show', 'contacts.view'], c.tenant_id,
             array[public.crm_sale_uid(c.sales_id)])
    from public.contacts c
    join allowed a on a.id = c.tenant_id
    where ((phone_key is not null
            and public.crm_contact_phone_keys(c.phone_jsonb) @> array[phone_key])
        or (email_key is not null
            and public.crm_contact_email_keys(c.email_jsonb) @> array[email_key]))
      and not coalesce(_exclude_type = 'contact' and c.id = _exclude_id, false)
  )
  select m.rt,
         case when m.vis then m.rid end,
         m.tid,
         case when m.vis then m.lbl end,
         case when m.vis then nullif(btrim(concat_ws(' ', s.first_name, s.last_name)), '') end,
         m.mo,
         m.vis
  from matches m
  left join public.sales s on s.id = m.owner_sale
  order by m.vis desc, m.rt, m.rid desc
  limit 20;
end;
$$;

comment on function public.crm_find_duplicates(bigint, text, text, text, bigint) is
  'Leads and contacts in the caller''s companies with the same phone or email. Details only for records the caller may open; others only as "exists".';

revoke all on function public.crm_find_duplicates(bigint, text, text, text, bigint) from public, anon;
grant execute on function public.crm_find_duplicates(bigint, text, text, text, bigint) to authenticated, service_role;
