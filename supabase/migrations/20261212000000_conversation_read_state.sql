-- Persist each user's read position independently of the conversation row.
create table if not exists public.conversation_reads (
  conversation_id bigint not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_reads_user_updated_idx
  on public.conversation_reads (user_id, updated_at desc);

alter table public.conversation_reads enable row level security;

drop policy if exists conversation_reads_select_self on public.conversation_reads;
create policy conversation_reads_select_self
  on public.conversation_reads for select to authenticated
  using (user_id = auth.uid());

drop policy if exists conversation_reads_insert_self on public.conversation_reads;
create policy conversation_reads_insert_self
  on public.conversation_reads for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists conversation_reads_update_self on public.conversation_reads;
create policy conversation_reads_update_self
  on public.conversation_reads for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update on public.conversation_reads to authenticated;
