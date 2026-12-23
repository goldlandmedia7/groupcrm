-- Overdue reminders (migration 20261223160000_overdue_reminders): one daily
-- digest per person, company and kind (overdue tasks, missed lead follow-ups,
-- overdue invoices), only for active people who may still see that module,
-- never twice a day, and only the scheduler may send it. Throwaway users,
-- rolled back. pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(17);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon, service_role;

-- A: Company Admin of Goldland, S: Sales in Goldland, X: Sales in Abbadi Tech,
-- D: Sales in Goldland whose account is disabled after the fixtures are made.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','S','X','D'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'reminder-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Reminder'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.sale(lbl text) returns bigint language sql as $$
  select s.id from public.sales s join _ids i on i.uid = s.user_id where i.label = lbl $$;
create or replace function pg_temp.role_id(rkey text) returns bigint language sql as $$
  select id from public.access_roles where tenant_id is null and role_key = rkey $$;

insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
values (pg_temp.uid('A'), 1, pg_temp.role_id('company_admin'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('S'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('D'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day');

-- Tasks: S has two overdue, one finished, one due later; D and X one overdue each.
insert into public.tasks (tenant_id, text, type, status, assignee_user_id, assigned_by, due_date)
values (1, 'Reminder test overdue 1', 'None', 'todo', pg_temp.uid('S'), pg_temp.uid('A'), now() - interval '3 days'),
       (1, 'Reminder test overdue 2', 'None', 'in_progress', pg_temp.uid('S'), pg_temp.uid('A'), now() - interval '2 days'),
       (1, 'Reminder test due later', 'None', 'todo', pg_temp.uid('S'), pg_temp.uid('A'), now() + interval '2 days'),
       (1, 'Reminder test disabled', 'None', 'todo', pg_temp.uid('D'), pg_temp.uid('A'), now() - interval '3 days'),
       (2, 'Reminder test Abbadi', 'None', 'todo', pg_temp.uid('X'), pg_temp.uid('X'), now() - interval '3 days');
with t as (
  insert into public.tasks (tenant_id, text, type, status, assignee_user_id, assigned_by, due_date)
  values (1, 'Reminder test finished', 'None', 'todo', pg_temp.uid('S'), pg_temp.uid('A'), now() - interval '3 days')
  returning id
) insert into _vars select 'done_task', id from t;
update public.tasks set status = 'done' where id = (select v from _vars where k = 'done_task');

-- Leads board: S owns one missed follow-up and created another (no owner);
-- an archived and a lost lead do not count.
insert into public.deals (tenant_id, name, stage, sales_id, owner_id, next_follow_up)
values (1, 'Reminder test owned', 'WARM', pg_temp.sale('A'), pg_temp.sale('S'), now() - interval '2 days'),
       (1, 'Reminder test created', 'NEW', pg_temp.sale('S'), null, now() - interval '5 days'),
       (1, 'Reminder test future', 'NEW', pg_temp.sale('S'), pg_temp.sale('S'), now() + interval '2 days');
insert into public.deals (tenant_id, name, stage, sales_id, owner_id, next_follow_up, archived_at)
values (1, 'Reminder test archived', 'NEW', pg_temp.sale('S'), pg_temp.sale('S'), now() - interval '2 days', now());
with d as (
  insert into public.deals (tenant_id, name, stage, sales_id, owner_id, next_follow_up)
  values (1, 'Reminder test lost', 'NEW', pg_temp.sale('S'), pg_temp.sale('S'), now() - interval '2 days')
  returning id
) insert into _vars select 'lost_deal', id from d;
update public.deals set stage = 'LOST' where id = (select v from _vars where k = 'lost_deal');

-- Lead inbox: one missed follow-up owned by S.
insert into public.leads (tenant_id, title, stage, source, owner_id, next_followup_at)
values (1, 'Reminder test inbox lead', 'NEW', 'manual', pg_temp.sale('S'), now() - interval '1 day');

-- Invoices: A created one overdue and one paid; S (Sales, no invoice access)
-- created one overdue.
insert into public.invoices (tenant_id, invoice_number, client_name, gross_amount, vat_rate, retention_rate, issue_date, due_date, created_by)
values (1, 'REM-TEST-1', 'Reminder client', 1000, 0.05, 0, current_date - 40, current_date - 10, pg_temp.uid('A')),
       (1, 'REM-TEST-3', 'Reminder client', 1000, 0.05, 0, current_date - 40, current_date - 10, pg_temp.uid('S'));
with i as (
  insert into public.invoices (tenant_id, invoice_number, client_name, gross_amount, vat_rate, retention_rate, issue_date, due_date, created_by)
  values (1, 'REM-TEST-2', 'Reminder client', 1000, 0.05, 0, current_date - 40, current_date - 10, pg_temp.uid('A'))
  returning id
) insert into _vars select 'paid_invoice', id from i;
-- Payments are written only under this flag (as crm_record_invoice_payment does).
select set_config('crm.recording_payment', 'on', true);
update public.invoices set amount_paid = net_payable where id = (select v from _vars where k = 'paid_invoice');
select set_config('crm.recording_payment', '', true);

update public.sales set disabled = true where user_id = pg_temp.uid('D');

-- Runs `sql` as a user, anon or the service role; returns the first value or the error.
create or replace function pg_temp.run_as(lbl text, sql text) returns text language plpgsql as $$
declare r text;
begin
  if lbl = 'service' then
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    execute 'set local role service_role';
  elsif lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
  begin
    execute sql into r;
  exception when others then
    r := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return coalesce(r, 'null');
end $$;

create or replace function pg_temp.digest(lbl text, kind text, tid bigint default 1) returns text language sql as $$
  select coalesce((select item_count::text from public.reminder_digests_sent d
                    where d.user_id = pg_temp.uid(lbl) and d.tenant_id = tid and d.kind = digest.kind), 'none') $$;
create or replace function pg_temp.notes(lbl text) returns bigint language sql as $$
  select count(*) from public.user_notifications n
   where n.user_id = pg_temp.uid(lbl) and n.notification_type like 'reminder_%' $$;

-- ===================== ONLY THE SCHEDULER =====================
select alike(pg_temp.run_as('S', 'select public.crm_send_overdue_reminders()::text'),
  'blocked: permission denied%', 'a signed-in person cannot send reminders');
select alike(pg_temp.run_as('anon', 'select public.crm_send_overdue_reminders()::text'),
  'blocked: permission denied%', 'anonymous visitors cannot send reminders');
select is(pg_temp.run_as('service', format('select public.crm_send_overdue_reminders(%L::date)::text', (now() at time zone 'Asia/Dubai')::date + 5)),
  'blocked: Reminder day must be today', 'reminders cannot be sent for another day');

-- ===================== THE DAILY RUN =====================
select ok(pg_temp.run_as('service', 'select public.crm_send_overdue_reminders()::text') ~ '^[0-9]+$',
  'the scheduler sends the daily reminders');

select is(pg_temp.digest('S', 'overdue_tasks'), '2',
  'overdue tasks: open ones assigned to the person, not finished or not yet due');
select is(pg_temp.digest('S', 'missed_followups'), '3',
  'missed follow-ups: leads owned or created, plus the lead inbox; archived and lost do not count');
select is(pg_temp.digest('A', 'overdue_invoices'), '1',
  'overdue invoices: unpaid invoices the person created; paid ones do not count');
select is(pg_temp.digest('S', 'overdue_invoices'), 'none',
  'no invoice reminder for someone without access to invoices');
select is(pg_temp.digest('X', 'overdue_tasks', 2), '1',
  'reminders are per company');
select is(pg_temp.digest('X', 'overdue_tasks', 1), 'none',
  'nothing from a company the person is not in');
select is(pg_temp.notes('D'), 0::bigint, 'a disabled account gets no reminders');

select is((select title || ' | ' || body || ' | ' || (payload ->> 'path')
             from public.user_notifications
            where user_id = pg_temp.uid('S') and notification_type = 'reminder_overdue_tasks'),
  '2 overdue tasks | Goldland Contracting LLC: the oldest was due '
    || to_char((now() - interval '3 days') at time zone 'Asia/Dubai', 'FMDD Mon YYYY')
    || '. Open My Day to catch up. | /my-day',
  'the reminder says how many, since when, and opens My Day');

select is(pg_temp.notes('S'), 2::bigint, 'one notification per kind, not one per item');
select is(pg_temp.run_as('service', 'select public.crm_send_overdue_reminders()::text') || '|' || pg_temp.notes('S'),
  '0|2', 'running again the same day sends nothing new');

-- ===================== THE LEDGER =====================
select is(pg_temp.run_as('S', format('select count(*)::text from public.reminder_digests_sent where user_id = %L', pg_temp.uid('A'))),
  '0', 'people cannot see someone else''s reminders');
select alike(pg_temp.run_as('S', format(
  'insert into public.reminder_digests_sent (user_id, tenant_id, kind, digest_date, item_count) values (%L, 1, ''overdue_tasks'', current_date + 1, 1)',
  pg_temp.uid('S'))),
  'blocked: permission denied%', 'the ledger cannot be written directly');

select is((select schedule from cron.job where jobname = 'overdue-reminders'),
  '0 4 * * *', 'the job runs daily at 08:00 Dubai time');

select * from finish();
ROLLBACK;
