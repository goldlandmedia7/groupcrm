-- "Trust this device for 30 days" for two-step login.
--
-- After someone passes the authenticator code (session level aal2), the
-- browser may ask to be trusted. It receives a random 256-bit token once;
-- only its SHA-256 hash is stored. Later sign-ins on that browser present the
-- token instead of a code, for 30 days at most.
--
-- * A token belongs to one person and works only for them.
-- * People see their own trusted devices (never the hashes) and can forget
--   them all. An admin's two-step reset or offboarding forgets them too.
-- * At most 10 trusted devices per person; the oldest is dropped first.

create table if not exists public.mfa_trusted_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  label text not null default 'Browser',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists mfa_trusted_devices_user_idx on public.mfa_trusted_devices (user_id);

alter table public.mfa_trusted_devices enable row level security;
revoke all on public.mfa_trusted_devices from public, anon, authenticated;
-- The hash column is not readable by users.
grant select (id, user_id, label, created_at, expires_at, last_used_at, revoked_at)
  on public.mfa_trusted_devices to authenticated;
grant all on public.mfa_trusted_devices to service_role;

drop policy if exists mfa_trusted_devices_own_read on public.mfa_trusted_devices;
create policy mfa_trusted_devices_own_read on public.mfa_trusted_devices
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Trusts the current browser. Only right after the code was entered (aal2).
-- Returns the token; it is never shown again.
create or replace function public.crm_trust_this_device(_label text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  token text;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Enter your authenticator code first' using errcode = '42501';
  end if;

  token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.mfa_trusted_devices (user_id, token_hash, label)
  values (me, encode(extensions.digest(token, 'sha256'), 'hex'),
          left(coalesce(nullif(btrim(_label), ''), 'Browser'), 80));

  -- Keep the 10 newest active devices.
  update public.mfa_trusted_devices d
     set revoked_at = now()
   where d.user_id = me and d.revoked_at is null
     and d.id not in (select k.id from public.mfa_trusted_devices k
                      where k.user_id = me and k.revoked_at is null
                      order by k.created_at desc limit 10);
  return token;
end;
$$;

revoke all on function public.crm_trust_this_device(text) from public, anon;
grant execute on function public.crm_trust_this_device(text) to authenticated, service_role;

-- Whether `_token` is a live trusted device of `_user_id`. Service role only
-- (the access-management function checks it for admin actions).
create or replace function public.crm_trusted_device_valid(_user_id uuid, _token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  found uuid;
begin
  if _user_id is null or _token is null or _token !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  update public.mfa_trusted_devices d
     set last_used_at = now()
   where d.user_id = _user_id
     and d.token_hash = encode(extensions.digest(_token, 'sha256'), 'hex')
     and d.revoked_at is null
     and d.expires_at > now()
  returning d.id into found;
  return found is not null;
end;
$$;

revoke all on function public.crm_trusted_device_valid(uuid, text) from public, anon, authenticated;
grant execute on function public.crm_trusted_device_valid(uuid, text) to service_role;

-- The signed-in person asks: is this browser trusted for me?
create or replace function public.crm_is_trusted_device(_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  return public.crm_trusted_device_valid(auth.uid(), _token);
end;
$$;

revoke all on function public.crm_is_trusted_device(text) from public, anon;
grant execute on function public.crm_is_trusted_device(text) to authenticated, service_role;

-- Forgets the person's trusted devices: all of them, or the one given.
create or replace function public.crm_forget_trusted_devices(_device_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  update public.mfa_trusted_devices
     set revoked_at = now()
   where user_id = auth.uid() and revoked_at is null
     and (_device_id is null or id = _device_id);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.crm_forget_trusted_devices(uuid) from public, anon;
grant execute on function public.crm_forget_trusted_devices(uuid) to authenticated, service_role;
