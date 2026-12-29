-- A note belongs to the company of the contact or deal it is about.
--
-- Notes were saved without a company, so the column default put every one of them
-- in company 1. Staff of the other companies could not save notes on their own
-- contacts, and company 1 staff could add notes to any company's contact.
-- * The company is now taken from the contact or deal, whatever the caller sends.
--   Row level security then checks the caller against that company.
-- * Notes follow their contact or deal when it moves to another company.
-- * Notes already saved under the wrong company are corrected.

create or replace function public.crm_set_note_tenant()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  record_tenant bigint;
begin
  if tg_table_name = 'contact_notes' then
    select c.tenant_id into record_tenant from public.contacts c where c.id = new.contact_id;
  else
    select d.tenant_id into record_tenant from public.deals d where d.id = new.deal_id;
  end if;
  new.tenant_id := coalesce(record_tenant, new.tenant_id);
  return new;
end;
$$;

create or replace function public.crm_move_notes_with_record()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'contacts' then
    update public.contact_notes set tenant_id = new.tenant_id where contact_id = new.id;
  else
    update public.deal_notes set tenant_id = new.tenant_id where deal_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.crm_set_note_tenant() from public, anon, authenticated;
revoke all on function public.crm_move_notes_with_record() from public, anon, authenticated;

drop trigger if exists crm_set_note_tenant on public.contact_notes;
create trigger crm_set_note_tenant before insert or update of contact_id, tenant_id on public.contact_notes
for each row execute function public.crm_set_note_tenant();
drop trigger if exists crm_set_note_tenant on public.deal_notes;
create trigger crm_set_note_tenant before insert or update of deal_id, tenant_id on public.deal_notes
for each row execute function public.crm_set_note_tenant();

drop trigger if exists crm_move_notes_with_record on public.contacts;
create trigger crm_move_notes_with_record after update of tenant_id on public.contacts
for each row when (old.tenant_id is distinct from new.tenant_id)
execute function public.crm_move_notes_with_record();
drop trigger if exists crm_move_notes_with_record on public.deals;
create trigger crm_move_notes_with_record after update of tenant_id on public.deals
for each row when (old.tenant_id is distinct from new.tenant_id)
execute function public.crm_move_notes_with_record();

update public.contact_notes n set tenant_id = c.tenant_id
  from public.contacts c
 where c.id = n.contact_id and c.tenant_id is not null and n.tenant_id is distinct from c.tenant_id;
update public.deal_notes n set tenant_id = d.tenant_id
  from public.deals d
 where d.id = n.deal_id and d.tenant_id is not null and n.tenant_id is distinct from d.tenant_id;
