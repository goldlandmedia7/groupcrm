-- Adds the money received including VAT to the project payment totals, so a
-- project can show its contract, paid and balance with VAT as well.
-- Same view and same access as migration 20261230220000, with one more column
-- at the end.
create or replace view public.project_payments
with (security_invoker = true) as
with readable as materialized (
  select t.id
  from public.tenants t
  where public.crm_is_admin()
     or (public.crm_is_tenant_member(t.id)
         and (public.crm_has_permission((select auth.uid()), 'invoices.list', t.id)
              or public.crm_has_permission((select auth.uid()), 'invoices.view', t.id)
              or public.crm_has_permission((select auth.uid()), 'invoices.show', t.id)))
), invoiced as (
  select i.project_id,
         sum(case when i.net_payable > 0
                  then round(i.amount_paid * (i.net_payable - i.vat_amount) / i.net_payable, 2)
                  else 0 end) as paid,
         sum(i.amount_paid) as received,
         sum(i.balance_due) as due,
         min(i.due_date) filter (where i.balance_due > 0) as next_due_date
  from public.invoices i
  where i.project_id is not null
  group by i.project_id
)
select p.id,
       p.tenant_id,
       coalesce(p.contract_value, 0) as contract_amount,
       coalesce(p.advance_amount, 0) as advance_paid,
       coalesce(v.paid, 0) as invoices_paid,
       coalesce(p.advance_amount, 0) + coalesce(v.paid, 0) as paid,
       coalesce(p.contract_value, 0) - coalesce(p.advance_amount, 0) - coalesce(v.paid, 0) as balance,
       coalesce(v.due, 0) as payment_due,
       v.next_due_date,
       coalesce(p.advance_amount, 0) + coalesce(v.received, 0) as paid_with_vat
from public.projects p
join readable r on r.id = p.tenant_id
left join invoiced v on v.project_id = p.id;

revoke all on public.project_payments from public, anon, authenticated;
grant select on public.project_payments to authenticated;

notify pgrst, 'reload schema';
