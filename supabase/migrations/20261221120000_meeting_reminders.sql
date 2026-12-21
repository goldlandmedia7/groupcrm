-- Meeting reminders: an in-app notification shortly before a scheduled
-- meeting, for the host and every invited or admitted colleague.
-- Runs every minute from pg_cron; a reminder is sent at most once per
-- person per meeting (meeting_reminders_sent is the idempotency ledger).

create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.meeting_reminders_sent (
  meeting_id bigint not null references public.meetings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  tenant_id bigint not null references public.tenants (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (meeting_id, user_id)
);

alter table public.meeting_reminders_sent enable row level security;

-- People may see their own reminder history; only the reminder job writes.
drop policy if exists meeting_reminders_sent_own_select on public.meeting_reminders_sent;
create policy meeting_reminders_sent_own_select
  on public.meeting_reminders_sent
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.meeting_reminders_sent from public, anon, authenticated;
grant select on table public.meeting_reminders_sent to authenticated;

create or replace function public.crm_send_meeting_reminders(
  _lead interval default interval '15 minutes'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent integer := 0;
  r record;
begin
  -- Scheduler / service role only: a signed-in person may not trigger it.
  if auth.uid() is not null then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _lead < interval '1 minute' or _lead > interval '1 day' then
    raise exception using errcode = '22023', message = 'Reminder lead must be between 1 minute and 1 day';
  end if;

  for r in
    with due as (
      select m.id, m.tenant_id, m.host_id
        from public.meetings m
       where m.status = 'scheduled'
         and m.scheduled_start > now()
         and m.scheduled_start <= now() + _lead
    ),
    people as (
      select d.id as meeting_id, d.tenant_id, d.host_id as user_id
        from due d
       where d.host_id is not null
      union
      select d.id, d.tenant_id, p.user_id
        from due d
        join public.meeting_participants p on p.meeting_id = d.id
       where p.user_id is not null
         and p.invite_status in ('invited', 'admitted')
    ),
    active_people as (
      select pe.*
        from people pe
        join public.sales s on s.user_id = pe.user_id
       where not coalesce(s.disabled, false)
         and coalesce(s.status, 'active') = 'active'
         and s.deleted_at is null
    ),
    claimed as (
      insert into public.meeting_reminders_sent (meeting_id, user_id, tenant_id)
      select meeting_id, user_id, tenant_id from active_people
      on conflict do nothing
      returning meeting_id, user_id, tenant_id
    )
    select c.meeting_id, c.user_id, c.tenant_id, m.title, m.scheduled_start, m.timezone
      from claimed c
      join public.meetings m on m.id = c.meeting_id
  loop
    perform public.crm_notify(
      r.tenant_id,
      r.user_id,
      null,
      'meeting_reminder',
      'Starting soon: ' || r.title,
      'Starts at ' || to_char(
        r.scheduled_start at time zone (
          -- An unknown zone name must not break the whole job.
          case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = r.timezone)
               then r.timezone else 'Asia/Dubai' end
        ),
        'HH24:MI')
        || '. Open the meeting to join.',
      jsonb_build_object('meeting_id', r.meeting_id)
    );
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

revoke all on function public.crm_send_meeting_reminders(interval) from public, anon, authenticated;
grant execute on function public.crm_send_meeting_reminders(interval) to service_role;

-- Every minute. Re-running this migration replaces the job, never duplicates it.
select cron.unschedule(jobid) from cron.job where jobname = 'meeting-reminders';
select cron.schedule(
  'meeting-reminders',
  '* * * * *',
  $job$select public.crm_send_meeting_reminders();$job$
);
