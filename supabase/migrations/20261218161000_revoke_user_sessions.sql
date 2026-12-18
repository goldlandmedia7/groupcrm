-- Signs a person out of every device. Used when an account is suspended or a
-- person is offboarded: the auth ban stops new sign-ins, and this removes the
-- sessions and refresh tokens that already exist, so no device can renew its
-- token. Optionally removes their two-step login factors (offboarding).
--
-- Service role only: the user-access edge function calls it after checking
-- that the caller holds users.manage in every company of the person.
create or replace function public.crm_revoke_user_sessions(_user_id uuid, _remove_factors boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  delete from auth.refresh_tokens where user_id::text = _user_id::text;
  delete from auth.sessions where user_id = _user_id;
  get diagnostics removed = row_count;
  if _remove_factors then
    delete from auth.mfa_factors where user_id = _user_id;
  end if;
  return removed;
end;
$$;

revoke all on function public.crm_revoke_user_sessions(uuid, boolean) from public, anon, authenticated;
grant execute on function public.crm_revoke_user_sessions(uuid, boolean) to service_role;
