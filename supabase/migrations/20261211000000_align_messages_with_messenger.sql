-- Keep the persisted message shape aligned with MessengerPage while retaining
-- legacy columns and rows. This is intentionally additive for deployed DBs.
alter table public.messages
  add column if not exists conversation_id bigint
    references public.conversations(id) on update cascade on delete cascade,
  add column if not exists tenant_id bigint
    references public.tenants(id) on update cascade on delete set null,
  add column if not exists body text,
  add column if not exists sender_name text,
  add column if not exists sender_role text,
  add column if not exists reactions jsonb not null default '[]'::jsonb,
  add column if not exists attachments jsonb not null default '[]'::jsonb,
  add column if not exists project_ref text,
  add column if not exists project_id bigint,
  add column if not exists created_at timestamptz not null default now();

-- Preserve the message text and time in databases that still have the legacy
-- column names. Dynamic SQL keeps this migration valid for both table layouts.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'text'
  ) then
    execute 'update public.messages set body = coalesce(body, text) where body is null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'timestamp'
  ) then
    execute 'update public.messages set created_at = timestamp where timestamp is not null';
  end if;
end
$$;

create index if not exists idx_messages_conversation_created_at
  on public.messages (conversation_id, created_at);
