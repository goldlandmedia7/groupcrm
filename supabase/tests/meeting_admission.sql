begin;

select plan(9);

select has_table('public', 'meetings', 'meetings table exists');
select has_table('public', 'meeting_participants', 'meeting_participants table exists');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.meetings'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.meeting_participants'::regclass),
  'meetings and meeting_participants have row level security enabled'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.meeting_participants'::regclass
      and conname = 'meeting_participants_meeting_user_key'
      and contype = 'u'
  ),
  'one invitation per (meeting_id, user_id)'
);

select ok(
  not exists (
    select 1 from pg_policy
    where polrelid in ('public.meetings'::regclass, 'public.meeting_participants'::regclass)
      and (
        pg_get_expr(polqual, polrelid) = 'true'
        or pg_get_expr(polwithcheck, polrelid) = 'true'
      )
  ),
  'no meeting policy is USING (true) / WITH CHECK (true)'
);

select ok(
  not exists (
    select 1 from pg_policy
    where polrelid in ('public.meetings'::regclass, 'public.meeting_participants'::regclass)
      and 'anon'::regrole = any (polroles)
  ),
  'anonymous users have no meeting policy (guests go through Edge Functions)'
);

select ok(
  not exists (
    select 1 from pg_policy
    where polrelid = 'public.meeting_participants'::regclass
      and polcmd in ('w', 'a')
      and coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') like '%user_id = ( SELECT auth.uid()%'
  ),
  'participants cannot insert or update their own row directly (self-requests use meeting-member-request)'
);

select policies_are(
  'public', 'meeting_participants',
  array['meeting_participants_read', 'meeting_participants_insert', 'meeting_participants_update', 'meeting_participants_delete'],
  'meeting_participants has exactly the reviewed policies'
);

select policies_are(
  'public', 'meetings',
  array['meetings_tenant_read', 'meetings_insert', 'meetings_update', 'meetings_delete'],
  'meetings has exactly the reviewed policies'
);

select * from finish();
rollback;
