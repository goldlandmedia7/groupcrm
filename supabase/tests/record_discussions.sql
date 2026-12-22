-- Lead and project discussions. Run inside a transaction that is rolled back:
--   begin; \i migration; \i this file; rollback;
-- Raises if any check fails.
create temp table results(check_name text, expected text, actual text) on commit drop;
grant all on results to authenticated;

create or replace function pg_temp.act(_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', _user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.as_owner() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end;
$$;

do $$
declare
  admin_user uuid := (
    select s.user_id from public.sales s
    join public.tenant_memberships m on m.user_id = s.user_id and m.tenant_id = 1 and m.status = 'active'
    where s.administrator and not coalesce(s.disabled, false)
    order by s.id limit 1);
  -- Another active member of company 1 who is not an administrator.
  colleague uuid := (
    select s.user_id from public.sales s
    join public.tenant_memberships m on m.user_id = s.user_id and m.tenant_id = 1 and m.status = 'active'
      and coalesce(m.effective_from, now()) <= now() and (m.effective_to is null or m.effective_to > now())
    where s.user_id <> admin_user and not s.administrator and not coalesce(s.disabled, false)
    order by s.id limit 1);
  colleague_sale bigint := (select s.id from public.sales s where s.user_id = colleague);
  -- A third active member, for the "joins when added to the team" check.
  third_user uuid;
  outsider uuid := gen_random_uuid();
  lead_a bigint;
  lead_b bigint;
  chat_a bigint;
  chat_again bigint;
  chat_b bigint;
  project_from_lead bigint;
  project_chat bigint;
  colleague_sees_lead_b boolean;
  outcome text;
begin
  if admin_user is null or colleague is null then
    raise exception 'Test needs an administrator and another active member of company 1';
  end if;
  select s.user_id into third_user from public.sales s
  join public.tenant_memberships m on m.user_id = s.user_id and m.tenant_id = 1 and m.status = 'active'
    and coalesce(m.effective_from, now()) <= now() and (m.effective_to is null or m.effective_to > now())
  where s.user_id not in (admin_user, colleague) and not coalesce(s.disabled, false)
  order by s.id limit 1;

  -- Two leads: A owned by the colleague, B owned by nobody in particular.
  insert into public.deals (tenant_id, name, stage, sales_id, amount)
  values (1, 'Discussion test villa', 'NEW', colleague_sale, 6500) returning id into lead_a;
  insert into public.deals (tenant_id, name, stage, amount)
  values (1, 'Discussion test office', 'NEW', 9000) returning id into lead_b;

  -- Administrator opens lead A's discussion.
  perform pg_temp.act(admin_user);
  chat_a := public.crm_open_record_discussion('deal', lead_a);
  chat_again := public.crm_open_record_discussion('deal', lead_a);
  perform pg_temp.as_owner();

  insert into results values
    ('one discussion per lead', chat_a::text, chat_again::text),
    ('lead chat type', 'lead', (select type from public.conversations where id = chat_a)),
    ('lead chat linked to the lead', lead_a::text,
      (select discussion_deal_id::text from public.conversations where id = chat_a)),
    ('lead chat named after the lead', 'Lead: Discussion test villa',
      (select name from public.conversations where id = chat_a)),
    ('opener is a member, not the owner', 'member',
      (select participant_role from public.conversation_participants
        where conversation_id = chat_a and user_id = admin_user)),
    ('lead owner joined automatically', '1',
      (select count(*)::text from public.conversation_participants
        where conversation_id = chat_a and user_id = colleague and left_at is null)),
    ('lead owner told they were added', '1',
      (select count(*)::text from public.user_notifications
        where conversation_id = chat_a and user_id = colleague and notification_type = 'conversation_added'));

  -- A message in the discussion notifies the other members (existing trigger).
  perform pg_temp.act(admin_user);
  perform public.crm_send_message(chat_a, 'Client is asking for a discount.');
  perform pg_temp.as_owner();
  insert into results values ('message notifies the lead owner', '1',
    (select count(*)::text from public.user_notifications
      where conversation_id = chat_a and user_id = colleague and notification_type = 'message'));

  -- Someone with no company membership cannot open or probe a lead.
  perform pg_temp.act(outsider);
  begin
    perform public.crm_open_record_discussion('deal', lead_a);
    outcome := 'ok';
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.as_owner();
  insert into results values ('outsider cannot open a lead discussion', 'blocked: Record not found.', outcome);

  perform pg_temp.act(admin_user);
  begin
    perform public.crm_open_record_discussion('deal', -1);
    outcome := 'ok';
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  insert into results values ('missing lead looks the same as a hidden one', 'blocked: Record not found.', outcome);

  begin
    perform public.crm_open_record_discussion('invoice', lead_a);
    outcome := 'ok';
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  insert into results values ('unknown record type refused', 'blocked: Unsupported record type.', outcome);
  perform pg_temp.as_owner();

  -- The colleague may open lead B only if their record scope lets them see it.
  perform pg_temp.act(colleague);
  colleague_sees_lead_b := exists (select 1 from public.deals where id = lead_b);
  begin
    chat_b := public.crm_open_record_discussion('deal', lead_b);
    outcome := 'ok';
  exception when others then outcome := 'blocked';
  end;
  perform pg_temp.as_owner();
  insert into results values ('opening follows the lead''s visibility',
    case when colleague_sees_lead_b then 'ok' else 'blocked' end, outcome);

  -- Direct writes cannot take over or relink a discussion.
  perform pg_temp.act(admin_user);
  begin
    insert into public.conversations (tenant_id, type, name, discussion_deal_id)
    values (1, 'channel', 'Hijack', lead_b);
    outcome := 'ok';
  exception when others then outcome := 'blocked';
  end;
  insert into results values ('app cannot link a chat to a lead directly', 'blocked', outcome);

  begin
    insert into public.conversations (tenant_id, type, name) values (1, 'lead', 'Fake lead chat');
    outcome := 'ok';
  exception when others then outcome := 'blocked';
  end;
  insert into results values ('app cannot create a lead chat directly', 'blocked', outcome);

  begin
    update public.conversations set discussion_deal_id = lead_b where id = chat_a;
    outcome := case when found then 'ok' else 'no rows' end;
  exception when others then outcome := 'blocked';
  end;
  insert into results values ('app cannot move a discussion to another lead', 'blocked', outcome);
  perform pg_temp.as_owner();

  -- Converting lead A: its discussion becomes the project's discussion.
  insert into public.projects (tenant_id, name, current_stage, status, progress_percent, deal_id, created_by)
  values (1, 'Discussion test villa', 'New Project', 'in_progress', 10, lead_a, admin_user)
  returning id into project_from_lead;

  insert into results values
    ('converted lead''s chat now belongs to the project', project_from_lead::text,
      (select discussion_project_id::text from public.conversations where id = chat_a)),
    ('converted chat is a project chat', 'project',
      (select type from public.conversations where id = chat_a)),
    ('project link used by the chat header', project_from_lead::text,
      (select project_id from public.conversations where id = chat_a)),
    ('history kept: earlier message still in the chat', '1',
      (select count(*)::text from public.messages where conversation_id = chat_a));

  perform pg_temp.act(admin_user);
  project_chat := public.crm_open_record_discussion('project', project_from_lead);
  chat_again := public.crm_open_record_discussion('deal', lead_a);
  perform pg_temp.as_owner();
  insert into results values
    ('project page opens the same discussion', chat_a::text, project_chat::text),
    ('lead page still opens it after conversion', chat_a::text, chat_again::text);

  -- Joining the project team joins the discussion.
  if third_user is not null then
    insert into public.project_members (project_id, user_id, project_role)
    values (project_from_lead::text, third_user, 'site_engineer');
    insert into results values ('new team member joins the project discussion', '1',
      (select count(*)::text from public.conversation_participants
        where conversation_id = chat_a and user_id = third_user and left_at is null));
  else
    insert into results values ('new team member joins the project discussion', 'skipped', 'skipped');
  end if;
end;
$$;

select check_name, expected, actual,
  case when expected = actual then 'PASS' else 'FAIL' end as result
from results;

do $$
declare failures int := (select count(*) from results where expected is distinct from actual);
begin
  if failures > 0 then
    raise exception '% record discussion check(s) failed', failures;
  end if;
end;
$$;
