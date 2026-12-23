-- Editing and deleting quotations and invoices safely.
--
-- RLS already decides who may edit (quotations.edit / invoices.edit) or
-- delete (quotations.delete / invoices.delete) within their company, and the
-- prepare triggers keep numbers, companies and computed totals right. These
-- triggers add what RLS cannot see:
--   * a quotation that has been invoiced keeps its prices and cannot be
--     deleted, so an invoice never points at a changed or missing quote;
--   * an approved quotation cannot be deleted (the client accepted it); it can
--     be marked rejected first if it was approved by mistake;
--   * an invoice with payments recorded cannot be deleted, so money received
--     is never lost (deleting would remove its payments too).
-- Every edit and delete is already written to the audit log by
-- crm_quotations_audit / crm_invoices_audit.

-- ---------------------------------------------------------------------------
-- 1. Quotations
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so it can count invoices the caller may not be able to
-- read. It runs only on a row RLS already let the caller change, and only
-- reads invoices of that quotation's company.
create or replace function public.crm_quotations_guard_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoice_count integer;
begin
  select count(*) into invoice_count
    from public.invoices i
   where i.tenant_id = old.tenant_id
     and i.quotation_ref = old.quote_number;

  if tg_op = 'DELETE' then
    if invoice_count > 0 then
      raise exception using errcode = '23503',
        message = format(
          'This quotation has %s invoice(s), so it cannot be deleted.',
          invoice_count);
    end if;
    if old.status = 'approved' then
      raise exception using errcode = '23503',
        message = 'An approved quotation cannot be deleted. Mark it as rejected first if it was approved by mistake.';
    end if;
    return old;
  end if;

  -- Runs after crm_quotations_10_prepare, so the totals here are the
  -- server-computed ones.
  if invoice_count > 0 and (
       new.total_amount is distinct from old.total_amount
    or new.vat_rate is distinct from old.vat_rate
    or new.payment_milestones is distinct from old.payment_milestones) then
    raise exception using errcode = '23514',
      message = 'This quotation has been invoiced, so its items and prices cannot change.';
  end if;
  return new;
end;
$$;

revoke all on function public.crm_quotations_guard_change() from public, anon, authenticated;

drop trigger if exists crm_quotations_20_guard on public.quotations;
create trigger crm_quotations_20_guard
  before update or delete on public.quotations
  for each row execute function public.crm_quotations_guard_change();

-- ---------------------------------------------------------------------------
-- 2. Invoices
-- ---------------------------------------------------------------------------
create or replace function public.crm_invoices_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.amount_paid > 0
     or exists (select 1 from public.invoice_payments p where p.invoice_id = old.id) then
    raise exception using errcode = '23503',
      message = 'This invoice has payments recorded, so it cannot be deleted.';
  end if;
  return old;
end;
$$;

revoke all on function public.crm_invoices_guard_delete() from public, anon, authenticated;

drop trigger if exists crm_invoices_20_guard_delete on public.invoices;
create trigger crm_invoices_20_guard_delete
  before delete on public.invoices
  for each row execute function public.crm_invoices_guard_delete();
