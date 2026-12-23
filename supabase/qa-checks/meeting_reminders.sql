-- Meeting reminders. Run inside a transaction that is rolled back:
--   begin; \i migration; \i this file; rollback;
-- Raises if any check fails.
create temp table results(check_name text, expected text, actual text) on commit drop;

do $$
declare
  host uuid := (select user_id from public.sales where user_id is not null order by id limit 1);
  invitee uuid := (select user_id from public.sales where user_id is not null and user_id <> host order by id limit 1);
  declined uuid := (select user_id from public.sales where user_id is not null and user_id not in (host, invitee) order by id limit 1);
  soon bigint;
  later bigint;
  first_run int;
  second_run int;
begin
  insert into public.meetings (tenant_id, title, kind, host_id, scheduled_start, scheduled_end, timezone, status, room_name, join_code)
  values (1, 'Reminder test soon', 'scheduled', host, now() + interval '10 minutes', now() + interval '40 minutes', 'Asia/Dubai', 'scheduled', 'TEST-ROOM-SOON', 'TEST-SOON-0001')
  returning id into soon;
  insert into public.meetings (tenant_id, title, kind, host_id, scheduled_start, scheduled_end, timezone, status, room_name, join_code)
  values (1, 'Reminder test later', 'scheduled', host, now() + interval '3 hours', now() + interval '4 hours', 'Not/AZone', 'scheduled', 'TEST-ROOM-LATER', 'TEST-LATE-0001')
  returning id into later;
  insert into public.meeting_participants (meeting_id, user_id, role, invite_status) values
    (soon, invitee, 'attendee', 'invited'),
    (soon, declined, 'attendee', 'declined');

  first_run := public.crm_send_meeting_reminders();
  second_run := public.crm_send_meeting_reminders();

  insert into results values
    ('host and invitee reminded once', '2', first_run::text),
    ('second run sends nothing new', '0', second_run::text),
    ('host got a reminder', '1', (select count(*)::text from public.user_notifications where user_id = host and notification_type = 'meeting_reminder' and payload->>'meeting_id' = soon::text)),
    ('declined person not reminded', '0', (select count(*)::text from public.user_notifications where user_id = declined and notification_type = 'meeting_reminder')),
    ('meeting in 3 hours not reminded yet', '0', (select count(*)::text from public.meeting_reminders_sent where meeting_id = later));

  -- A bad zone name only matters once the meeting is due: must not fail.
  update public.meetings set scheduled_start = now() + interval '5 minutes' where id = later;
  insert into results values ('unknown time zone does not break the job', '1', public.crm_send_meeting_reminders()::text);

  -- A signed-in person cannot trigger reminders.
  perform set_config('request.jwt.claims', json_build_object('sub', invitee, 'role', 'authenticated')::text, true);
  begin
    perform public.crm_send_meeting_reminders();
    insert into results values ('signed-in user blocked', 'blocked', 'ok');
  exception when others then
    insert into results values ('signed-in user blocked', 'blocked', 'blocked');
  end;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Grants: users cannot execute the function or write the ledger.
insert into results values
  ('authenticated cannot execute', 'false', has_function_privilege('authenticated', 'public.crm_send_meeting_reminders(interval)', 'EXECUTE')::text),
  ('authenticated cannot insert ledger', 'false', has_table_privilege('authenticated', 'public.meeting_reminders_sent', 'INSERT')::text),
  ('ledger has RLS on', 'true', (select relrowsecurity::text from pg_class where oid = 'public.meeting_reminders_sent'::regclass)),
  ('job scheduled once', '1', (select count(*)::text from cron.job where jobname = 'meeting-reminders'));

select * from results;

do $$
declare failures text;
begin
  select string_agg(check_name || ': expected ' || expected || ', got ' || actual, '; ')
    into failures from results where expected is distinct from actual;
  if failures is not null then
    raise exception 'meeting_reminders checks failed: %', failures;
  end if;
end $$;
