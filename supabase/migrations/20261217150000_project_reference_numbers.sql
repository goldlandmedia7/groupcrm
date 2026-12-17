-- Project reference numbers (GL-PRJ-2026-001) were random three-digit
-- numbers generated in the browser, so two projects could share one, and
-- chat #tags resolve projects by reference. The database now assigns the
-- next number per company and year under a transaction lock, records the
-- creator, and a unique index guards the invariant.

create or replace function public.crm_assign_project_reference()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  prefix text;
  ref_year text := to_char(coalesce(new.created_at, now()), 'YYYY');
  next_number integer;
begin
  new.created_by := coalesce(new.created_by, auth.uid());

  if coalesce(btrim(new.reference_no), '') <> '' then
    return new;
  end if;

  prefix := case new.tenant_id
    when 1 then 'GL'
    when 2 then 'AT'
    when 3 then 'CV'
    else 'GR'
  end;

  -- Serialises numbering per company and year; released at commit.
  perform pg_advisory_xact_lock(hashtext('project_reference:' || new.tenant_id || ':' || ref_year));

  select coalesce(max(substring(p.reference_no from '^[A-Z]+-PRJ-[0-9]{4}-([0-9]+)$')::integer), 0) + 1
    into next_number
  from public.projects p
  where p.tenant_id = new.tenant_id
    and p.reference_no like prefix || '-PRJ-' || ref_year || '-%';

  new.reference_no := prefix || '-PRJ-' || ref_year || '-' || lpad(next_number::text, 3, '0');
  return new;
end;
$function$;

revoke all on function public.crm_assign_project_reference() from public, anon, authenticated;

drop trigger if exists crm_projects_assign_reference on public.projects;
create trigger crm_projects_assign_reference
  before insert on public.projects
  for each row execute function public.crm_assign_project_reference();

do $$
begin
  if exists (
    select 1 from public.projects
    where reference_no is not null
    group by tenant_id, reference_no
    having count(*) > 1
  ) then
    raise exception 'Duplicate project reference numbers exist; resolve them before adding the unique index.';
  end if;
end
$$;

create unique index if not exists projects_tenant_reference_no_key
  on public.projects (tenant_id, reference_no)
  where reference_no is not null;
