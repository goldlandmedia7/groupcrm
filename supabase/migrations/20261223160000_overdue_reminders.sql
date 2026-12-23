-- Overdue reminders: one in-app notification a day per person and company for
-- each kind of late work they own, sent at 08:00 Dubai time from pg_cron:
--   * overdue tasks       - open tasks assigned to them, due before today;
--   * missed follow-ups   - open leads they own whose follow-up date has passed
--                           (Leads board: deals.next_follow_up, owner or creator;
--                           lead inbox: leads.next_followup_at, owner);
--   * overdue invoices    - invoices they created with a balance left after the
--                           due date.
-- A digest, not one alert per item, so a long backlog never floods anyone.
-- People are reminded only while their account is active and they still hold
-- the module's list permission in that company. At most one digest per
-- person, company, kind and day (reminder_digests_sent is the ledger).
-- Every notification also goes out as a web push through the existing trigger.

create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.reminder_digests_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  tenant_id bigint not null references public.tenants (id) on delete cascade,
  kind text not null
    check (kind in ('overdue_tasks', 'missed_followups', 'overdue_invoices')),
  digest_date date not null,
  item_count integer not null check (item_count > 0),
  sent_at timestamptz not null default now(),
  primary key (user_id, tenant_id, kind, digest_date)
);

alter table public.reminder_digests_sent enable row level security;

-- People may see their own reminder history; only the reminder job writes.
drop policy if exists reminder_digests_sent_own_select on public.reminder_digests_sent;
create policy reminder_digests_sent_own_select
  on public.reminder_digests_sent
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.reminder_digests_sent from public, anon, authenticated;
grant select on table public.reminder_digests_sent to authenticated;

create or replace function public.crm_send_overdue_reminders(
  _today date default (now() at time zone 'Asia/Dubai')::date
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent integer := 0;
  day_start timestamptz := _today::timestamp at time zone 'Asia/Dubai';
  r record;
begin
  -- Scheduler / service role only: a signed-in person may not trigger it.
  if auth.uid() is not null then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _today is null
     or abs(_today - (now() at time zone 'Asia/Dubai')::date) > 1 then
    raise exception using errcode = '22023', message = 'Reminder day must be today';
  end if;

  for r in
    with items as (
      select t.tenant_id, t.assignee_user_id as user_id,
             'overdue_tasks'::text as kind, 'tasks.list'::text as permission_key,
             t.due_date as due_at
        from public.tasks t
       where t.status in ('todo', 'in_progress', 'on_hold', 'awaiting_review')
         and t.due_date < day_start
      union all
      select d.tenant_id, public.crm_sale_uid(coalesce(d.owner_id, d.sales_id)),
             'missed_followups', 'deals.list', d.next_follow_up
        from public.deals d
       where d.archived_at is null
         and d.next_follow_up < day_start
         and coalesce(d.stage, '') !~* '^(won|lost|junk)'
      union all
      select l.tenant_id, public.crm_sale_uid(l.owner_id),
             'missed_followups', 'leads.list', l.next_followup_at
        from public.leads l
       where l.archived_at is null
         and l.next_followup_at < day_start
         and coalesce(l.stage, '') !~* '^(won|lost|junk)'
      union all
      select i.tenant_id, i.created_by,
             'overdue_invoices', 'invoices.list', i.due_date::timestamp at time zone 'Asia/Dubai'
        from public.invoices i
       where i.balance_due > 0
         and i.due_date < _today
    ),
    -- crm_has_permission also requires an active, not deleted account.
    visible as (
      select it.*
        from items it
       where it.user_id is not null
         and it.tenant_id is not null
         and public.crm_has_permission(it.user_id, it.permission_key, it.tenant_id)
    ),
    summary as (
      select v.user_id, v.tenant_id, v.kind, count(*)::integer as item_count,
             min(v.due_at) as oldest_due
        from visible v
       group by v.user_id, v.tenant_id, v.kind
    ),
    claimed as (
      insert into public.reminder_digests_sent (user_id, tenant_id, kind, digest_date, item_count)
      select s.user_id, s.tenant_id, s.kind, _today, s.item_count from summary s
      on conflict do nothing
      returning user_id, tenant_id, kind, item_count
    )
    select c.user_id, c.tenant_id, c.kind, c.item_count, s.oldest_due,
           coalesce(tn.name, 'Your company') as company
      from claimed c
      join summary s using (user_id, tenant_id, kind)
      left join public.tenants tn on tn.id = c.tenant_id
  loop
    perform public.crm_notify(
      r.tenant_id,
      r.user_id,
      null,
      'reminder_' || r.kind,
      r.item_count || ' ' || case r.kind
        when 'overdue_tasks' then case when r.item_count = 1 then 'overdue task' else 'overdue tasks' end
        when 'missed_followups' then case when r.item_count = 1 then 'missed lead follow-up' else 'missed lead follow-ups' end
        else case when r.item_count = 1 then 'overdue invoice' else 'overdue invoices' end
      end,
      r.company || ': the oldest was due '
        || to_char(r.oldest_due at time zone 'Asia/Dubai', 'FMDD Mon YYYY') || '. '
        || case r.kind
             when 'overdue_tasks' then 'Open My Day to catch up.'
             when 'missed_followups' then 'Open Leads to follow up.'
             else 'Open Invoices to chase payment.'
           end,
      jsonb_build_object('path', case r.kind
        when 'overdue_tasks' then '/my-day'
        when 'missed_followups' then '/deals'
        else '/invoices'
      end)
    );
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

revoke all on function public.crm_send_overdue_reminders(date) from public, anon, authenticated;
grant execute on function public.crm_send_overdue_reminders(date) to service_role;

-- Daily at 04:00 UTC = 08:00 Dubai. Re-running this migration replaces the job.
select cron.unschedule(jobid) from cron.job where jobname = 'overdue-reminders';
select cron.schedule(
  'overdue-reminders',
  '0 4 * * *',
  $job$select public.crm_send_overdue_reminders();$job$
);
