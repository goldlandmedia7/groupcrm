begin;

select plan(14);

select ok(
  not exists (
    select 1 from pg_class relation
    join pg_namespace schema on schema.oid = relation.relnamespace
    where schema.nspname = 'public'
      and relation.relkind = 'r'
      and not relation.relrowsecurity
  ),
  'every public table has row level security enabled'
);

select has_table('public', 'projects', 'projects table exists');
select col_is_pk('public', 'projects', 'id', 'projects has a primary key');
select has_column('public', 'projects', 'tenant_id', 'projects is tenant scoped');
select has_table('public', 'tenant_memberships', 'tenant memberships exist');
select has_column('public', 'tenant_memberships', 'user_id', 'memberships use auth user IDs');
select has_column('public', 'tenant_memberships', 'effective_from', 'memberships have an effective start');
select has_column('public', 'tenant_memberships', 'effective_to', 'memberships support expiration');

select ok(
  exists (
    select 1 from pg_policy policy
    join pg_class relation on relation.oid = policy.polrelid
    join pg_namespace schema on schema.oid = relation.relnamespace
    where schema.nspname = 'public'
      and relation.relname = 'projects'
      and policy.polname = 'crm_access_projects_insert'
      and policy.polpermissive = false
      and pg_get_expr(policy.polwithcheck, policy.polrelid) like '%crm_has_permission%projects.create%'
  ),
  'project creation has a restrictive explicit permission check'
);

select ok(
  exists (
    select 1 from pg_policy policy
    where policy.polrelid = 'public.projects'::regclass
      and policy.polname = 'projects_tenant_insert'
      and pg_get_expr(policy.polwithcheck, policy.polrelid) like '%tenant_memberships%'
  ),
  'project creation requires tenant membership or admin authorization'
);

select ok(
  exists (
    select 1 from pg_trigger trigger_row
    where trigger_row.tgrelid = 'public.messages'::regclass
      and trigger_row.tgname = 'messages_set_tenant_from_conversation'
      and not trigger_row.tgisinternal
  ),
  'message tenant is derived from its conversation'
);

select ok(
  exists (
    select 1 from pg_policy policy
    where policy.polrelid = 'public.messages'::regclass
      -- Replaced the older "Enable insert for admin or approved member" policy
      -- in migration 20261214090000_fix_message_insert_rls.sql.
      and policy.polname = 'messages_insert_authorized_tenant_member'
      and pg_get_expr(policy.polwithcheck, policy.polrelid) like '%tenant_memberships%'
  ),
  'message insert policy requires active tenant membership or admin'
);

select ok(
  exists (
    select 1 from pg_proc procedure
    join pg_namespace schema on schema.oid = procedure.pronamespace
    where schema.nspname = 'public'
      and procedure.proname = 'crm_send_message'
      and procedure.prosecdef
      and procedure.proconfig @> array['search_path=""']
      and has_function_privilege('authenticated', procedure.oid, 'EXECUTE')
      and not has_function_privilege('anon', procedure.oid, 'EXECUTE')
  ),
  'message RPC is secured and only executable by authenticated users'
);

select ok(
  exists (
    select 1 from pg_proc procedure
    join pg_namespace schema on schema.oid = procedure.pronamespace
    where schema.nspname = 'public'
      and procedure.proname = 'crm_has_permission'
      and procedure.prosecdef
      and procedure.proconfig @> array['search_path=""']
  ),
  'permission helper is SECURITY DEFINER with an empty search path'
);

select * from finish();
rollback;
