-- Align public.leads with what the lead screens write. QA's leads table was
-- a stub (title, contact, company, stage, status, value, owner), so every
-- insert from LeadCreate failed on unknown columns. Columns are added only
-- when missing, so this is a no-op where the full table already exists.
-- owner_id stays a bigint reference to sales.id (the declarative schema's
-- uuid owner_id could never reference the bigint sales.id).

do $$
begin
  if to_regclass('public.leads') is null then
    raise exception 'public.leads must exist before aligning its columns.';
  end if;
end
$$;

alter table public.leads
  add column if not exists source text not null default 'manual',
  add column if not exists source_meta jsonb not null default '{}'::jsonb,
  add column if not exists service text,
  add column if not exists project_type text,
  add column if not exists location text,
  add column if not exists priority text not null default 'normal',
  add column if not exists risk_flag jsonb,
  add column if not exists next_followup_at timestamp with time zone,
  add column if not exists lost_reason text,
  add column if not exists junk_reason text,
  add column if not exists normalized_phone extensions.citext,
  add column if not exists normalized_email extensions.citext,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists archived_at timestamp with time zone;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.leads'::regclass and conname = 'leads_priority_check'
  ) then
    alter table public.leads
      add constraint leads_priority_check
      check (priority in ('normal', 'high', 'urgent', 'critical'));
  end if;
end
$$;

-- Duplicate detection looks leads up by phone/email within a company.
create index if not exists leads_tenant_normalized_phone_idx
  on public.leads (tenant_id, normalized_phone)
  where normalized_phone is not null;
create index if not exists leads_tenant_normalized_email_idx
  on public.leads (tenant_id, normalized_email)
  where normalized_email is not null;

-- The creator is always the signed-in user, never a client-supplied id.
create or replace function public.crm_set_lead_audit_columns()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := coalesce(new.created_at, now());
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.crm_set_lead_audit_columns() from public, anon, authenticated;

drop trigger if exists crm_leads_set_audit_columns on public.leads;
create trigger crm_leads_set_audit_columns
  before insert or update on public.leads
  for each row execute function public.crm_set_lead_audit_columns();
