-- New contacts, client organisations and deals are never assumed to be company 1.
--
-- The app did not say which company a new record was for and the column default
-- answered "company 1", so staff of the other companies were refused and people
-- in several companies filed everything under company 1.
-- * The default is gone. When the company is missing, it is the only company where
--   the caller may add such a record; otherwise the insert fails and says why.
-- * A company that is given is left alone: row level security decides, as before.
-- * The contact and organisation views expose the company of each record.
-- Existing rows are not changed.

create or replace function public.crm_default_record_tenant()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  allowed bigint[];
begin
  if new.tenant_id is not null then
    return new;
  end if;
  if auth.uid() is not null then
    select array_agg(t.id) into allowed
      from public.tenants t
     where t.active and public.crm_has_permission(auth.uid(), tg_argv[0], t.id);
    if allowed is null then
      raise exception 'You do not have permission to add this record.' using errcode = '42501';
    end if;
    if cardinality(allowed) = 1 then
      new.tenant_id := allowed[1];
      return new;
    end if;
  end if;
  raise exception 'Choose which operating company this record belongs to.';
end;
$$;
revoke all on function public.crm_default_record_tenant() from public, anon, authenticated;

alter table public.contacts alter column tenant_id drop default;
alter table public.organizations alter column tenant_id drop default;
alter table public.deals alter column tenant_id drop default;

-- "05_" runs before the triggers that read the company, such as the stage rules.
drop trigger if exists "05_default_record_tenant" on public.contacts;
create trigger "05_default_record_tenant" before insert on public.contacts
for each row execute function public.crm_default_record_tenant('contacts.create');
drop trigger if exists "05_default_record_tenant" on public.organizations;
create trigger "05_default_record_tenant" before insert on public.organizations
for each row execute function public.crm_default_record_tenant('companies.create');
drop trigger if exists "05_default_record_tenant" on public.deals;
create trigger "05_default_record_tenant" before insert on public.deals
for each row execute function public.crm_default_record_tenant('deals.create');

create or replace view public.companies_summary with (security_invoker = on) as
 select o.id, o.created_at, o.name, o.sector, o.size, o.linkedin_url, o.website,
    o.phone_number, o.address, o.zipcode, o.city, o.state_abbr, o.sales_id,
    o.context_links, o.country, o.description, o.revenue, o.tax_identifier, o.logo,
    count(distinct d.id) as nb_deals,
    count(distinct co.id) as nb_contacts,
    o.tenant_id
   from public.organizations o
     left join public.deals d on o.id = d.company_id
     left join public.contacts co on o.id = co.company_id
  group by o.id;

create or replace view public.contacts_summary with (security_invoker = on) as
 select co.id, co.first_name, co.last_name, co.gender, co.title, co.background, co.avatar,
    co.first_seen, co.last_seen, co.has_newsletter, co.status, co.tags, co.company_id,
    co.sales_id, co.linkedin_url, co.email_jsonb, co.phone_jsonb,
    jsonb_path_query_array(co.email_jsonb, '$[*]."email"'::jsonpath)::text as email_fts,
    jsonb_path_query_array(co.phone_jsonb, '$[*]."number"'::jsonpath)::text as phone_fts,
    c.name as company_name,
    count(distinct t.id) filter (where t.done_date is null) as nb_tasks,
    co.tenant_id
   from public.contacts co
     left join public.tasks t on co.id = t.contact_id
     left join public.organizations c on co.company_id = c.id
  group by co.id, c.name;

notify pgrst, 'reload schema';
