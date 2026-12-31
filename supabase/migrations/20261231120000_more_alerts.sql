-- More alerts, and a way to check that alerts reach a device.
--
-- * Invited to a meeting: the person invited is told (calls have their own alert).
-- * Assigned to a project: the new project engineer, or a person added to the
--   project team, is told. Changes with no signed-in person (e.g. a leaver's
--   handover, which sends its own summary) raise nothing.
-- * Payment recorded: the person who created the invoice is told, if they may
--   still see invoices of that company.
-- * crm_send_test_alert: sends the caller, and only the caller, a test alert.
--
-- Nobody is told about their own action (crm_notify checks this). Each row in
-- user_notifications is also pushed to the person's devices (20261223120000).

create or replace function public.crm_meeting_invite_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.meetings;
begin
  select * into m from public.meetings where id = new.meeting_id;
  if m.id is null or m.kind = 'call' or m.status not in ('scheduled', 'live') then
    return null;
  end if;
  perform public.crm_notify(
    m.tenant_id, new.user_id, m.host_id, 'meeting_invite',
    'Meeting invitation: ' || coalesce(nullif(btrim(m.title), ''), 'Meeting'),
    public.crm_person_name(m.host_id) || ' invited you'
      || coalesce(', ' || to_char(m.scheduled_start at time zone 'Asia/Dubai', 'FMDD Mon YYYY HH24:MI')
                  || ' Dubai time', '') || '.',
    jsonb_build_object('meeting_id', m.id));
  return null;
end;
$$;

drop trigger if exists crm_meeting_invite_alert on public.meeting_participants;
create trigger crm_meeting_invite_alert
  after insert on public.meeting_participants
  for each row
  when (new.user_id is not null and new.invite_status = 'invited')
  execute function public.crm_meeting_invite_alert();

create or replace function public.crm_project_engineer_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or new.engineer_id is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.engineer_id is not distinct from old.engineer_id then
    return null;
  end if;
  perform public.crm_notify(
    new.tenant_id, public.crm_sale_uid(new.engineer_id), actor, 'project_assigned',
    'Project assigned to you', coalesce(nullif(btrim(new.name), ''), 'Project'),
    jsonb_build_object('project_id', new.id));
  return null;
end;
$$;

drop trigger if exists crm_project_engineer_alert on public.projects;
create trigger crm_project_engineer_alert
  after insert or update of engineer_id on public.projects
  for each row execute function public.crm_project_engineer_alert();

create or replace function public.crm_project_member_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  p record;
begin
  if actor is null then
    return null;
  end if;
  select id, tenant_id, name into p from public.projects where id::text = new.project_id;
  if p.id is null then
    return null;
  end if;
  perform public.crm_notify(
    p.tenant_id, new.user_id, actor, 'project_assigned',
    'You were added to a project', coalesce(nullif(btrim(p.name), ''), 'Project'),
    jsonb_build_object('project_id', p.id));
  return null;
end;
$$;

drop trigger if exists crm_project_member_alert on public.project_members;
create trigger crm_project_member_alert
  after insert on public.project_members
  for each row execute function public.crm_project_member_alert();

create or replace function public.crm_invoice_payment_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv record;
begin
  select id, tenant_id, invoice_number, client_name, created_by into inv
    from public.invoices where id = new.invoice_id;
  if inv.created_by is null
     or not public.crm_has_permission(inv.created_by, 'invoices.list', inv.tenant_id) then
    return null;
  end if;
  perform public.crm_notify(
    inv.tenant_id, inv.created_by, new.created_by, 'payment_recorded',
    'Payment recorded: AED ' || to_char(new.amount, 'FM999,999,999,990.00'),
    concat_ws(' - ', inv.invoice_number, nullif(btrim(inv.client_name), '')),
    jsonb_build_object('invoice_id', inv.id, 'path', '/invoices'));
  return null;
end;
$$;

drop trigger if exists crm_invoice_payment_alert on public.invoice_payments;
create trigger crm_invoice_payment_alert
  after insert on public.invoice_payments
  for each row execute function public.crm_invoice_payment_alert();

-- Goes the whole way a real alert goes, so a person can see on their own
-- phone or computer that alerts work.
create or replace function public.crm_send_test_alert()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_tenant bigint;
begin
  if me is null then
    raise exception 'Sign in to send a test alert.' using errcode = '42501';
  end if;
  select tm.tenant_id into my_tenant
    from public.tenant_memberships tm
   where tm.user_id = me and tm.status = 'active'
   order by tm.is_default desc, tm.tenant_id
   limit 1;
  if my_tenant is null then
    raise exception 'You need an active company to get alerts.' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_notifications n
              where n.user_id = me and n.notification_type = 'test_alert'
                and n.created_at > now() - interval '10 seconds') then
    raise exception 'Wait a few seconds before sending another test alert.' using errcode = '54000';
  end if;
  -- Only the latest test stays in the list.
  delete from public.user_notifications
   where user_id = me and notification_type = 'test_alert';
  insert into public.user_notifications (tenant_id, user_id, notification_type, title, body)
  values (my_tenant, me, 'test_alert', 'Alerts are working',
          'This device will show calls, messages and reminders.');
end;
$$;

revoke all on function public.crm_meeting_invite_alert() from public, anon, authenticated;
revoke all on function public.crm_project_engineer_alert() from public, anon, authenticated;
revoke all on function public.crm_project_member_alert() from public, anon, authenticated;
revoke all on function public.crm_invoice_payment_alert() from public, anon, authenticated;
revoke all on function public.crm_send_test_alert() from public, anon;
grant execute on function public.crm_send_test_alert() to authenticated;
