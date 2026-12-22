-- Change history for projects, leads, quotations and invoices.
--
-- Every create, edit and delete made by a signed-in person is written to
-- user_access_audit_events (insert-only) with who did it and the old and new
-- values. Projects were already audited; this adds their list fields
-- (milestones, daily log, team, documents) and audits leads (deals),
-- quotations and invoices with one shared trigger.
--
-- Reading: audit admins keep reading everything (existing policy). Anyone who
-- can open a record may now read that record's history, and nothing else: the
-- new policy checks the record through its own RLS, so company and record
-- scope rules apply unchanged.

-- What changed in a list of items such as milestones: titles added and
-- removed, and watched fields changed on items present before and after.
-- Items are matched by their id (or, without one, by their whole value).
create or replace function public.crm_audit_list_diff(
  _before jsonb,
  _after jsonb,
  _label text,
  _watch text[]
) returns jsonb
language sql
immutable
set search_path = ''
as $$
  with b as (
    select coalesce(e ->> 'id', e::text) as k, e
    from jsonb_array_elements(case when jsonb_typeof(_before) = 'array' then _before else '[]'::jsonb end) e
  ), a as (
    select coalesce(e ->> 'id', e::text) as k, e
    from jsonb_array_elements(case when jsonb_typeof(_after) = 'array' then _after else '[]'::jsonb end) e
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'added', (select jsonb_agg(left(coalesce(a.e ->> _label, 'Untitled'), 200))
              from a where not exists (select 1 from b where b.k = a.k)),
    'removed', (select jsonb_agg(left(coalesce(b.e ->> _label, 'Untitled'), 200))
                from b where not exists (select 1 from a where a.k = b.k)),
    'changed', (select jsonb_agg(jsonb_build_object(
                  'item', left(coalesce(a.e ->> _label, 'Untitled'), 200),
                  'field', w, 'from', b.e -> w, 'to', a.e -> w))
                from a join b on a.k = b.k cross join unnest(_watch) w
                where a.e -> w is distinct from b.e -> w)
  ))
$$;

revoke execute on function public.crm_audit_list_diff(jsonb, jsonb, text, text[]) from public, anon, authenticated;

-- Long text is cut so one edit cannot bloat the log.
create or replace function public.crm_audit_value(_value jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(_value) = 'string' and length(_value #>> '{}') > 1000
              then to_jsonb(left(_value #>> '{}', 1000) || '…')
              else _value end
$$;

revoke execute on function public.crm_audit_value(jsonb) from public, anon, authenticated;

-- Projects: the existing audit, plus the list fields.
create or replace function public.crm_projects_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  changes jsonb := '{}'::jsonb;
  col text;
  diff jsonb;
  before_row jsonb;
  after_row jsonb;
begin
  -- System jobs and migrations have no person to record.
  if actor is null then
    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
    values (actor, old.tenant_id, 'project.deleted', jsonb_build_object(
      'project_id', old.id, 'reference_no', old.reference_no, 'name', old.name,
      'contract_value', old.contract_value, 'status', old.status));
    return null;
  end if;

  if tg_op = 'INSERT' then
    insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
    values (actor, new.tenant_id, 'project.created', jsonb_strip_nulls(jsonb_build_object(
      'project_id', new.id, 'reference_no', new.reference_no, 'name', new.name,
      'status', new.status, 'current_stage', new.current_stage,
      'deal_id', new.deal_id, 'advance_amount', new.advance_amount,
      'advance_paid_on', new.advance_paid_on, 'advance_method', new.advance_method,
      'advance_reference', new.advance_reference)));
    return null;
  end if;

  before_row := to_jsonb(old);
  after_row := to_jsonb(new);
  foreach col in array array['name', 'scope_summary', 'contract_value', 'site_location',
                             'start_date', 'target_completion_date', 'status',
                             'current_stage', 'engineer_id', 'authorities',
                             'completed_authorities', 'permit_expiry_date', 'deal_id',
                             'advance_amount', 'advance_paid_on', 'advance_method',
                             'advance_reference'] loop
    if before_row -> col is distinct from after_row -> col then
      changes := changes || jsonb_build_object(col, jsonb_build_object(
        'from', public.crm_audit_value(before_row -> col),
        'to', public.crm_audit_value(after_row -> col)));
    end if;
  end loop;

  foreach col in array array['milestones', 'daily_logs', 'team_members', 'noc_documents'] loop
    if before_row -> col is distinct from after_row -> col then
      diff := public.crm_audit_list_diff(
        before_row -> col, after_row -> col,
        case col when 'daily_logs' then 'date' when 'team_members' then 'name' else 'title' end,
        case col
          when 'milestones' then array['completed', 'due_date']
          when 'daily_logs' then array['work_summary', 'manpower_count']
          when 'team_members' then array['role']
          else array['status', 'expiry_date']
        end);
      if diff <> '{}'::jsonb then
        changes := changes || jsonb_build_object(col, jsonb_build_object('list', diff));
      end if;
    end if;
  end loop;

  if changes <> '{}'::jsonb then
    insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
    values (actor, new.tenant_id, 'project.updated', jsonb_build_object(
      'project_id', new.id, 'reference_no', new.reference_no, 'changes', changes));
  end if;
  return null;
end;
$function$;

-- Leads, quotations and invoices share one trigger. Arguments:
--   0 action prefix, 1 id key in details, 2 label column,
--   3 watched columns (comma separated),
--   4 watched columns logged as "changed" only (large lists such as line items).
create or replace function public.crm_record_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  prefix text := tg_argv[0];
  id_key text := tg_argv[1];
  label_col text := tg_argv[2];
  watched text[] := string_to_array(tg_argv[3], ',');
  summarised text[] := string_to_array(coalesce(tg_argv[4], ''), ',');
  before_row jsonb;
  after_row jsonb;
  row_data jsonb;
  changes jsonb := '{}'::jsonb;
  col text;
begin
  if actor is null then
    return null;
  end if;
  before_row := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  after_row := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_data := coalesce(after_row, before_row);

  if tg_op = 'UPDATE' then
    foreach col in array watched || summarised loop
      if before_row -> col is distinct from after_row -> col then
        changes := changes || jsonb_build_object(col,
          case when col = any(summarised)
               then jsonb_build_object('changed', true)
               else jsonb_build_object('from', public.crm_audit_value(before_row -> col),
                                       'to', public.crm_audit_value(after_row -> col))
          end);
      end if;
    end loop;
    if changes = '{}'::jsonb then
      return null;
    end if;
  end if;

  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (actor, (row_data ->> 'tenant_id')::bigint,
          prefix || '.' || case tg_op when 'INSERT' then 'created'
                                      when 'UPDATE' then 'updated'
                                      else 'deleted' end,
          jsonb_strip_nulls(jsonb_build_object(
            id_key, (row_data ->> 'id')::bigint,
            'label', left(row_data ->> label_col, 300),
            'changes', case when tg_op = 'UPDATE' then changes end)));
  return null;
end;
$function$;

revoke execute on function public.crm_record_audit() from public, anon, authenticated;

drop trigger if exists crm_deals_audit on public.deals;
create trigger crm_deals_audit
after insert or update or delete on public.deals
for each row execute function public.crm_record_audit(
  'lead', 'deal_id', 'name',
  'name,stage,amount,description,expected_closing_date,sales_id,owner_id,company_id,contact_ids,categories,next_follow_up,lead_source,reason,high_risk,archived_at,converted_at',
  '');

drop trigger if exists crm_quotations_audit on public.quotations;
create trigger crm_quotations_audit
after insert or update or delete on public.quotations
for each row execute function public.crm_record_audit(
  'quotation', 'quotation_id', 'quote_number',
  'quote_number,status,client_name,client_company,client_phone,client_email,deal_id,project_id,issue_date,valid_until,subtotal,vat_rate,vat_amount,total_amount,notes',
  'line_items,payment_milestones');

drop trigger if exists crm_invoices_audit on public.invoices;
create trigger crm_invoices_audit
after insert or update or delete on public.invoices
for each row execute function public.crm_record_audit(
  'invoice', 'invoice_id', 'invoice_number',
  'invoice_number,status,client_name,client_company,client_phone,client_email,project_id,quotation_ref,issue_date,due_date,gross_amount,vat_rate,vat_amount,retention_rate,retention_amount,net_payable,amount_paid,balance_due,payment_method,payment_reference,payment_date,notes',
  '');

-- Reading one record's history.
create index if not exists user_access_audit_project_idx
  on public.user_access_audit_events ((details ->> 'project_id'), created_at desc)
  where action like 'project%';
create index if not exists user_access_audit_lead_idx
  on public.user_access_audit_events ((details ->> 'deal_id'), created_at desc)
  where action like 'lead.%';
create index if not exists user_access_audit_quotation_idx
  on public.user_access_audit_events ((details ->> 'quotation_id'), created_at desc)
  where action like 'quotation.%';
create index if not exists user_access_audit_invoice_idx
  on public.user_access_audit_events ((details ->> 'invoice_id'), created_at desc)
  where action like 'invoice.%';

-- The record id from an event, or null when it is missing or not a number.
create or replace function public.crm_audit_record_id(_details jsonb, _key text)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case when _details ->> _key ~ '^[0-9]{1,18}$' then (_details ->> _key)::bigint end
$$;

revoke execute on function public.crm_audit_record_id(jsonb, text) from public, anon;
grant execute on function public.crm_audit_record_id(jsonb, text) to authenticated;

-- The subqueries run with the reader's own RLS on the record's table.
drop policy if exists user_access_audit_read_record_history on public.user_access_audit_events;
create policy user_access_audit_read_record_history
on public.user_access_audit_events
for select
to authenticated
using (
  case
    when action like 'project.%' or action like 'project_note.%' then exists (
      select 1 from public.projects p
      where p.id = public.crm_audit_record_id(details, 'project_id'))
    when action like 'lead.%' then exists (
      select 1 from public.deals d
      where d.id = public.crm_audit_record_id(details, 'deal_id'))
    when action like 'quotation.%' then exists (
      select 1 from public.quotations q
      where q.id = public.crm_audit_record_id(details, 'quotation_id'))
    when action like 'invoice.%' then exists (
      select 1 from public.invoices i
      where i.id = public.crm_audit_record_id(details, 'invoice_id'))
    else false
  end
);
