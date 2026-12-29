-- Private storage for chat files.
--
-- Chat files used the "attachments" bucket, which is public (notes, avatars and
-- logos show its public links), so anyone with a link could open them and any
-- signed-in person could delete them.
-- * New chat files go to the private "chat-files" bucket, at
--   <tenant>/<conversation>/<file>. Only members of that conversation can open or
--   add files, through links that expire.
-- * The person who uploaded a file can delete it once no message uses it, which
--   is how deleting a message removes its file.
-- * In "attachments", people can now delete only their own files. The server
--   functions that clean up note files are not affected.

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-files', 'chat-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

create or replace function public.crm_chat_file_allowed(_path text, _permission_keys text[])
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  chat public.conversations;
begin
  if auth.uid() is null or _path !~ '^[0-9]{1,18}/[0-9]{1,18}/[^/]+$' then
    return false;
  end if;
  select * into chat from public.conversations
   where id = split_part(_path, '/', 2)::bigint and tenant_id = split_part(_path, '/', 1)::bigint;
  return chat.id is not null
    and public.crm_is_conversation_participant(chat.id, auth.uid())
    and exists (select 1 from unnest(_permission_keys) key
                where public.crm_has_permission(auth.uid(), key, chat.tenant_id));
end;
$$;

create or replace function public.crm_chat_file_in_use(_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.messages m
    where m.conversation_id::text = split_part(_path, '/', 2)
      and m.attachments @> jsonb_build_array(jsonb_build_object('file_path', _path)));
$$;

revoke all on function public.crm_chat_file_allowed(text, text[]) from public, anon;
revoke all on function public.crm_chat_file_in_use(text) from public, anon;
grant execute on function public.crm_chat_file_allowed(text, text[]) to authenticated;
grant execute on function public.crm_chat_file_in_use(text) to authenticated;

drop policy if exists crm_chat_files_read on storage.objects;
create policy crm_chat_files_read on storage.objects for select to authenticated
using (bucket_id = 'chat-files'
  and public.crm_chat_file_allowed(name, array['messages.list', 'messages.show', 'messages.view']));

drop policy if exists crm_chat_files_upload on storage.objects;
create policy crm_chat_files_upload on storage.objects for insert to authenticated
with check (bucket_id = 'chat-files' and owner_id = (select auth.uid())::text
  and public.crm_chat_file_allowed(name, array['messages.create']));

drop policy if exists crm_chat_files_delete on storage.objects;
create policy crm_chat_files_delete on storage.objects for delete to authenticated
using (bucket_id = 'chat-files' and owner_id = (select auth.uid())::text
  and public.crm_chat_file_allowed(name, array['messages.create'])
  and not public.crm_chat_file_in_use(name));

drop policy if exists "Attachments 1mt4rzk_3" on storage.objects;
drop policy if exists crm_attachments_delete_own on storage.objects;
create policy crm_attachments_delete_own on storage.objects for delete to authenticated
using (bucket_id = 'attachments' and owner_id = (select auth.uid())::text);
