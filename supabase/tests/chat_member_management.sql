-- Who may add and remove conversation members (migration 20261222120000).
-- Creates throwaway users and records and rolls everything back. pgTAP
-- output; runs under `supabase test db` (pg_prove).
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid, sid bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- M: company admin. O: sales, owns the lead. S: sales, another member.
-- T: sales, someone to add.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['M','O','S','T'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'chat-members-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Member'), false, now(), now(), now());
    insert into _ids values (lbl, u, null);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
update _ids set sid = s.id from public.sales s where s.user_id = _ids.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, 1,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label = 'M' then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.sid(lbl text) returns bigint language sql as $$ select sid from _ids where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
create or replace function pg_temp.try(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql;
    outcome := 'ok';
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return outcome;
end $$;
create or replace function pg_temp.can_manage(lbl text, conv bigint) returns text language plpgsql as $$
declare r boolean;
begin
  perform pg_temp.act(lbl);
  r := public.crm_can_manage_conversation_members(conv);
  perform pg_temp.done();
  return r::text;
end $$;
create or replace function pg_temp.state(conv bigint, lbl text) returns text language sql as $$
  select case
    when cp.user_id is null then 'none'
    when cp.left_at is null then 'member'
    when cp.removed_by is not null then 'removed'
    else 'left' end
  from (select 1) one
  left join public.conversation_participants cp
    on cp.conversation_id = conv and cp.user_id = pg_temp.uid(lbl) $$;

do $$
declare
  lead_id bigint;
  chat bigint;
  channel bigint;
  s_can_manage_channels boolean;
begin
  insert into public.deals (tenant_id, name, stage, sales_id, amount)
  values (1, 'Member test villa', 'NEW', pg_temp.sid('O'), 5000) returning id into lead_id;

  -- The company admin opens the lead's discussion; the lead owner joins.
  perform pg_temp.act('M');
  chat := public.crm_open_record_discussion('deal', lead_id);
  perform pg_temp.done();
  perform pg_temp.rec('lead owner is in the discussion', 'member', pg_temp.state(chat, 'O'));

  -- Who may manage the discussion's members.
  perform pg_temp.rec('company admin manages a lead discussion', 'true', pg_temp.can_manage('M', chat));
  perform pg_temp.rec('lead owner (may edit the lead) manages its discussion', 'true', pg_temp.can_manage('O', chat));
  perform pg_temp.rec('company admin adds a colleague', 'ok',
    pg_temp.try('M', format('select public.crm_add_conversation_participants(%s, array[%L]::uuid[])', chat, pg_temp.uid('S'))));
  perform pg_temp.rec('a member who cannot edit the lead does not manage it', 'false', pg_temp.can_manage('S', chat));
  perform pg_temp.rec('that member cannot add people', 'blocked: Conversation not found.',
    pg_temp.try('S', format('select public.crm_add_conversation_participants(%s, array[%L]::uuid[])', chat, pg_temp.uid('T'))));
  perform pg_temp.rec('that member cannot remove people', 'blocked: Participant not found.',
    pg_temp.try('S', format('select public.crm_remove_conversation_participant(%s, %L)', chat, pg_temp.uid('O'))));
  perform pg_temp.rec('someone outside the discussion does not manage it', 'false', pg_temp.can_manage('T', chat));

  -- The lead owner adds and removes a person.
  perform pg_temp.rec('lead owner adds a person', 'ok',
    pg_temp.try('O', format('select public.crm_add_conversation_participants(%s, array[%L]::uuid[])', chat, pg_temp.uid('T'))));
  perform pg_temp.rec('added person is a member', 'member', pg_temp.state(chat, 'T'));
  perform pg_temp.rec('lead owner removes that person', 'ok',
    pg_temp.try('O', format('select public.crm_remove_conversation_participant(%s, %L)', chat, pg_temp.uid('T'))));
  perform pg_temp.rec('removal is recorded as a removal', 'removed', pg_temp.state(chat, 'T'));

  -- A removed person cannot let themselves back in; re-adding works.
  perform pg_temp.rec('company admin removes the lead owner', 'ok',
    pg_temp.try('M', format('select public.crm_remove_conversation_participant(%s, %L)', chat, pg_temp.uid('O'))));
  perform pg_temp.rec('removed person cannot rejoin from the lead page',
    'blocked: You were removed from this discussion. Ask someone who manages it to add you back.',
    pg_temp.try('O', format('select public.crm_open_record_discussion(''deal'', %s)', lead_id)));
  perform pg_temp.rec('removed person stays out', 'removed', pg_temp.state(chat, 'O'));
  perform pg_temp.rec('company admin adds them back', 'ok',
    pg_temp.try('M', format('select public.crm_add_conversation_participants(%s, array[%L]::uuid[])', chat, pg_temp.uid('O'))));
  perform pg_temp.rec('re-added person is a member again', 'member', pg_temp.state(chat, 'O'));

  -- Leaving by choice still allows rejoining.
  perform pg_temp.rec('lead owner leaves', 'ok',
    pg_temp.try('O', format('select public.crm_remove_conversation_participant(%s, %L)', chat, pg_temp.uid('O'))));
  perform pg_temp.rec('leaving is not a removal', 'left', pg_temp.state(chat, 'O'));
  perform pg_temp.rec('someone who left can rejoin', 'ok',
    pg_temp.try('O', format('select public.crm_open_record_discussion(''deal'', %s)', lead_id)));
  perform pg_temp.rec('rejoined', 'member', pg_temp.state(chat, 'O'));

  -- Managing members does not grant renaming or deleting the discussion.
  perform pg_temp.try('O', format('update public.conversations set name = ''Renamed'' where id = %s', chat));
  perform pg_temp.rec('lead owner cannot rename the discussion', 'Lead: Member test villa',
    (select name from public.conversations where id = chat));

  -- Channels: the owner manages; a plain member does not (unless they hold
  -- conversations.manage in the company).
  perform pg_temp.act('M');
  channel := public.crm_create_conversation(1, 'channel', 'Member test channel',
    array[pg_temp.uid('S')], null, null, null);
  perform pg_temp.done();
  s_can_manage_channels := public.crm_has_permission(pg_temp.uid('S'), 'conversations.manage', 1);
  perform pg_temp.rec('channel member without conversations.manage cannot add',
    case when s_can_manage_channels then 'ok' else 'blocked: Conversation not found.' end,
    pg_temp.try('S', format('select public.crm_add_conversation_participants(%s, array[%L]::uuid[])', channel, pg_temp.uid('T'))));
  perform pg_temp.rec('channel member cannot remove the owner',
    case when s_can_manage_channels then 'blocked: The conversation owner cannot be removed.'
         else 'blocked: Participant not found.' end,
    pg_temp.try('S', format('select public.crm_remove_conversation_participant(%s, %L)', channel, pg_temp.uid('M'))));
  perform pg_temp.rec('channel owner removes a member', 'ok',
    pg_temp.try('M', format('select public.crm_remove_conversation_participant(%s, %L)', channel, pg_temp.uid('S'))));
  perform pg_temp.rec('channel removal recorded', 'removed', pg_temp.state(channel, 'S'));

  -- Nobody can write membership rows directly.
  perform pg_temp.try('S', format(
    'update public.conversation_participants set removed_by = null, left_at = null where conversation_id = %s and user_id = %L',
    channel, pg_temp.uid('S')));
  perform pg_temp.rec('membership rows cannot be edited directly', 'removed', pg_temp.state(channel, 'S'));
end $$;

-- One TAP line per recorded check.
select ok(
  actual = expected,
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
