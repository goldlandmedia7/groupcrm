-- Push notifications to phones and browsers, also when Connect is closed.
--
-- Each device a person turns notifications on for stores one Web Push
-- subscription here. When a row is added to user_notifications, a trigger
-- asks the push-send edge function (through pg_net) to deliver it to that
-- person's devices. Only the notification id leaves the database in that
-- request; the function reads the rest with the service role.
--
-- The function's URL and its shared secret live in Vault under
-- 'push_function_url' and 'push_webhook_secret'. Until both exist the
-- trigger does nothing, so this migration is safe to apply first.

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique
    check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth_secret text not null check (length(auth_secret) between 8 and 100),
  user_agent text check (length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count integer not null default 0
);

comment on table public.push_subscriptions is
  'Web Push subscriptions, one per device and person. Written through crm_save_push_subscription; read by the push-send edge function.';

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- People see and remove only their own devices. Saving goes through the RPC
-- below, so a browser that changes hands moves to its new owner.
drop policy if exists push_subscriptions_own_select on public.push_subscriptions;
create policy push_subscriptions_own_select on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- Saves this device's subscription for the signed-in person. The same
-- browser endpoint can only belong to one person: whoever signed in last.
create or replace function public.crm_save_push_subscription(
  _endpoint text,
  _p256dh text,
  _auth text,
  _user_agent text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Sign in to turn on notifications.' using errcode = '42501';
  end if;
  delete from public.push_subscriptions
   where endpoint = _endpoint and user_id <> actor;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, user_agent)
  values (actor, _endpoint, _p256dh, _auth, left(_user_agent, 300))
  on conflict (endpoint) do update
     set p256dh = excluded.p256dh,
         auth_secret = excluded.auth_secret,
         user_agent = excluded.user_agent,
         failure_count = 0;
end;
$$;

revoke execute on function public.crm_save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.crm_save_push_subscription(text, text, text, text) to authenticated;

-- Asks the edge function to push a new notification to the person's devices.
create or replace function public.crm_push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  function_url text;
  webhook_secret text;
begin
  if not exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then
    return null;
  end if;
  select decrypted_secret into function_url
    from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into webhook_secret
    from vault.decrypted_secrets where name = 'push_webhook_secret';
  if function_url is null or webhook_secret is null then
    return null;
  end if;
  perform net.http_post(
    url := function_url,
    body := jsonb_build_object('notification_id', new.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-secret', webhook_secret),
    timeout_milliseconds := 5000);
  return null;
exception when others then
  -- A push problem must never stop the notification itself being saved.
  raise warning 'push request not sent: %', sqlstate;
  return null;
end;
$$;

revoke execute on function public.crm_push_notification() from public, anon, authenticated;

drop trigger if exists crm_user_notifications_push on public.user_notifications;
create trigger crm_user_notifications_push
after insert on public.user_notifications
for each row execute function public.crm_push_notification();
