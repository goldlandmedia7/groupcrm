-- Admin two-step login: who must use an authenticator app.
--
-- People who can manage users or roles, or read the access audit log, must
-- sign in with a second factor (Supabase Auth TOTP, session level aal2). The
-- app asks this function after sign-in; the user-access edge function asks it
-- before every privileged action and refuses an aal1 session.

create or replace function public.crm_requires_mfa(_user_id uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if _user_id is null then
    return false;
  end if;
  -- Signed-in users may only ask about themselves; the service role may ask
  -- about anyone.
  if auth.role() <> 'service_role' and _user_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;

  return exists (
    select 1
    from unnest(array['users.manage', 'roles.manage', 'audit.list']) as permission(key)
    cross join lateral (
      select null::bigint as tenant_id
      union all
      select m.tenant_id
      from public.tenant_memberships m
      where m.user_id = _user_id
        and m.status = 'active'
    ) scope
    where public.crm_has_permission(_user_id, permission.key, scope.tenant_id)
  );
end;
$$;

revoke all on function public.crm_requires_mfa(uuid) from public, anon;
grant execute on function public.crm_requires_mfa(uuid) to authenticated, service_role;
