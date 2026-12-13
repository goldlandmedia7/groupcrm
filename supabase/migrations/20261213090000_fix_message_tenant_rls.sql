-- Ensure messages inherit their tenant from the owning conversation. This
-- repairs legacy rows and prevents a browser-supplied tenant_id from being
-- the authority for message inserts.
update public.messages message
set tenant_id = conversation.tenant_id
from public.conversations conversation
where conversation.id = message.conversation_id
  and message.tenant_id is distinct from conversation.tenant_id;

create or replace function public.crm_set_message_tenant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select conversation.tenant_id
    into new.tenant_id
  from public.conversations conversation
  where conversation.id = new.conversation_id;

  if new.tenant_id is null then
    raise exception 'A valid conversation is required for this message.'
      using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke all on function public.crm_set_message_tenant() from public, anon, authenticated;

drop trigger if exists messages_set_tenant_from_conversation on public.messages;
create trigger messages_set_tenant_from_conversation
  before insert or update of conversation_id, tenant_id
  on public.messages
  for each row execute function public.crm_set_message_tenant();

drop policy if exists "Enable insert for admin or approved member" on public.messages;
create policy "Enable insert for admin or approved member" on public.messages
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.conversations conversation
      join public.tenant_memberships membership
        on membership.tenant_id = conversation.tenant_id
      where conversation.id = messages.conversation_id
        and membership.user_id = auth.uid()
        and membership.status = 'active'
    )
    or public.is_admin_scope('organization')
  );

drop policy if exists "Enable insert for conversation members or admin" on public.messages;
create policy "Enable insert for conversation members or admin" on public.messages
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.conversation_members member
      where member.user_id = auth.uid()
        and member.conversation_id = messages.conversation_id
        and member.status = 'active'
    )
    or public.is_admin_scope('organization')
  );
