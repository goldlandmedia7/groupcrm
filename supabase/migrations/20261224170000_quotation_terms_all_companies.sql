-- The general terms and conditions are the same for every operating company,
-- but only Goldland had published them, so Abbadi Tech and Casavera
-- quotations printed without them.
--
-- For each company with no published terms, publish a copy of Goldland's
-- current published terms (the text names no company). Each company keeps its
-- own copy and can change it later in Quotation terms. Runs once: a company
-- that already has published terms is left alone, and nothing happens if
-- Goldland has none. Quotations without a terms snapshot show the company's
-- published terms, so existing Abbadi and Casavera quotations get them too.

insert into public.quotation_terms_versions
  (tenant_id, status, introduction, preamble, clauses, closing,
   signatory_name, signatory_title, change_note, published_at)
select t.id, 'published', src.introduction, src.preamble, src.clauses, src.closing,
       src.signatory_name, src.signatory_title,
       'Copied from Goldland''s general terms (version ' || src.version || ').', now()
from public.tenants t
cross join lateral (
  select v.* from public.quotation_terms_versions v
   where v.tenant_id = 1 and v.status = 'published'
) src
where t.id <> 1
  and not exists (
    select 1 from public.quotation_terms_versions p
     where p.tenant_id = t.id and p.status = 'published');
