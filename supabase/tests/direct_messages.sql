-- Direct messages (migration 20261223160000). Creates throwaway users and
-- rolls everything back. pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- M: company admin. A, B, C: sales in company 1. D: sales in company 2 only.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['M','A','B','C','D'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'dm-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'D' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label = 'M' then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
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
-- Starts a conversation as lbl; returns its id, or 'blocked: <reason>'.
create or replace function pg_temp.start(lbl text, tenant bigint, kind text, others text[], title text default null)
returns text language plpgsql as $$
declare outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    outcome := public.crm_create_conversation(
      tenant, kind, title,
      array(select pg_temp.uid(o) from unnest(others) o)::uuid[])::text;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return outcome;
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
create or replace function pg_temp.visible(lbl text, conv bigint) returns text language plpgsql as $$
declare n bigint;
begin
  perform pg_temp.act(lbl);
  select count(*) into n from public.conversations where id = conv;
  perform pg_temp.done();
  return n::text;
end $$;

do $$
declare
  first_try text;
  dm bigint;
  again text;
  channel text;
begin
  -- Starting a DM works (it failed on the NOT NULL name before).
  first_try := pg_temp.start('A', 1, 'dm', array['B']);
  perform pg_temp.rec('a DM can be started', 'id', case when first_try ~ '^\d+$' then 'id' else first_try end);
  dm := nullif(regexp_replace(first_try, '\D', '', 'g'), '')::bigint;

  perform pg_temp.rec('DM has the neutral name',
    'Direct message', (select name from public.conversations where id = dm));
  perform pg_temp.rec('starter is in the DM', 'member', pg_temp.state(dm, 'A'));
  perform pg_temp.rec('other person is in the DM', 'member', pg_temp.state(dm, 'B'));
  perform pg_temp.rec('no "added" notification for a DM', '0',
    (select count(*)::text from public.user_notifications
      where conversation_id = dm and notification_type = 'conversation_added'));

  -- The same pair gets the same conversation, whoever starts it.
  perform pg_temp.rec('the other person reopens the same DM', dm::text,
    pg_temp.start('B', 1, 'dm', array['A']));
  perform pg_temp.rec('only one DM for the pair', '1',
    (select count(*)::text from public.conversations c
      where c.type = 'dm' and c.tenant_id = 1
        and exists (select 1 from public.conversation_participants p where p.conversation_id = c.id and p.user_id = pg_temp.uid('A'))
        and exists (select 1 from public.conversation_participants p where p.conversation_id = c.id and p.user_id = pg_temp.uid('B'))));

  -- Privacy: a third person cannot see it.
  perform pg_temp.rec('a colleague cannot see the DM', '0', pg_temp.visible('C', dm));
  perform pg_temp.rec('the other person can see the DM', '1', pg_temp.visible('B', dm));

  -- A DM stays between two people.
  perform pg_temp.rec('nobody can be added to a DM', 'blocked',
    split_part(pg_temp.try('A', format('select public.crm_add_conversation_participants(%s, array[%L]::uuid[])', dm, pg_temp.uid('C'))), ':', 1));
  perform pg_temp.rec('the starter cannot remove the other person',
    'blocked: Nobody can be removed from a direct message.',
    pg_temp.try('A', format('select public.crm_remove_conversation_participant(%s, %L)', dm, pg_temp.uid('B'))));
  perform pg_temp.rec('the other person is still in', 'member', pg_temp.state(dm, 'B'));

  -- Either person may leave, and messaging again brings them back.
  perform pg_temp.rec('the starter can leave', 'ok',
    pg_temp.try('A', format('select public.crm_remove_conversation_participant(%s, %L)', dm, pg_temp.uid('A'))));
  perform pg_temp.rec('starter has left', 'left', pg_temp.state(dm, 'A'));
  perform pg_temp.rec('starting again reopens the same DM', dm::text,
    pg_temp.start('A', 1, 'dm', array['B']));
  perform pg_temp.rec('starter is back in', 'member', pg_temp.state(dm, 'A'));

  perform pg_temp.rec('the other person can leave', 'ok',
    pg_temp.try('B', format('select public.crm_remove_conversation_participant(%s, %L)', dm, pg_temp.uid('B'))));
  again := pg_temp.start('A', 1, 'dm', array['B']);
  perform pg_temp.rec('messaging someone who left reopens the DM', dm::text, again);
  perform pg_temp.rec('they are back in', 'member', pg_temp.state(dm, 'B'));

  -- Rules that must still hold.
  perform pg_temp.rec('no DM with someone outside the company',
    'blocked: Every participant must be an active member of the selected company.',
    pg_temp.start('A', 1, 'dm', array['D']));
  perform pg_temp.rec('no DM with yourself',
    'blocked: A direct conversation needs exactly one other person.',
    pg_temp.start('A', 1, 'dm', array['A']));
  perform pg_temp.rec('no DM with two people',
    'blocked: A direct conversation needs exactly one other person.',
    pg_temp.start('A', 1, 'dm', array['B', 'C']));

  -- Channels are unchanged: a name is required and members are notified.
  perform pg_temp.rec('a channel still needs a name', 'blocked: A name is required.',
    pg_temp.start('M', 1, 'channel', array['C']));
  channel := pg_temp.start('M', 1, 'channel', array['C'], 'dm-test-site-team');
  perform pg_temp.rec('a channel can be created', 'id', case when channel ~ '^\d+$' then 'id' else channel end);
  perform pg_temp.rec('channel members are notified', '1',
    (select count(*)::text from public.user_notifications
      where conversation_id = nullif(regexp_replace(channel, '\D', '', 'g'), '')::bigint
        and notification_type = 'conversation_added' and user_id = pg_temp.uid('C')));
end $$;

-- One TAP line per recorded check.
select ok(
  actual = expected,
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
