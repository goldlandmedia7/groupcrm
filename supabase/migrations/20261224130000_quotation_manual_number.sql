-- Quotation numbers typed in by hand.
--
-- Until automatic GLE-style numbering starts (1 January 2027), some
-- quotations are made in Word or Excel with their own enquiry number, such as
-- GLE-412-NOV-2026. A quotation saved in the CRM may now carry that number:
-- * On create, a non-blank quote_number is kept after checks; blank keeps the
--   automatic number.
-- * On edit, the number may be corrected, unless an invoice refers to it.
-- * Checks: 1 to 40 characters, starting with a letter or digit, then letters,
--   digits, spaces, dots, slashes, underscores or dashes; unique per company
--   (the existing quotations_tenant_number_key index is the final guard).
-- Number changes are recorded by the existing crm_record_audit trigger.

create or replace function public.crm_check_quote_number(
  _tenant_id bigint, _number text, _quote_id bigint)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if _number !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$' then
    raise exception 'A quotation number can have up to 40 letters, numbers, spaces, dashes, dots or slashes.'
      using errcode = '23514';
  end if;
  if exists (select 1 from public.quotations q
              where q.tenant_id = _tenant_id and q.quote_number = _number
                and q.id is distinct from _quote_id) then
    raise exception 'Quotation number % is already used by this company.', _number
      using errcode = '23505';
  end if;
  return _number;
end;
$$;

revoke all on function public.crm_check_quote_number(bigint, text, bigint) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_quotations_prepare()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tenant_row record;
  terms record;
  line jsonb;
  lines jsonb := '[]'::jsonb;
  qty numeric;
  price numeric;
  line_total numeric;
  running numeric := 0;
  milestone jsonb;
  milestones jsonb := '[]'::jsonb;
  pct_total numeric := 0;
  pct_count integer := 0;
  fixed_total numeric := 0;
  fixed_value numeric;
  remainder numeric;
  section text;
  entry jsonb;
  manual_number text;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.creator_name := coalesce(public.crm_person_name(new.created_by), new.creator_name);
    new.issue_date := coalesce(new.issue_date, current_date);
    -- A number typed in by hand (from a Word or Excel quote) is kept after
    -- checks; otherwise the server numbers the quotation.
    manual_number := nullif(btrim(coalesce(new.quote_number, '')), '');
    if manual_number is not null then
      new.quote_number := public.crm_check_quote_number(new.tenant_id, manual_number, null);
    else
      new.quote_number := public.crm_next_document_number(
        'QT', new.tenant_id, to_char(new.issue_date, 'YYYY'));
    end if;
    -- The company's published master terms, frozen into this quotation.
    select v.id, v.version, v.introduction, v.preamble, v.clauses, v.closing,
           v.signatory_name, v.signatory_title
      into terms
      from public.quotation_terms_versions v
     where v.tenant_id = new.tenant_id and v.status = 'published';
    new.terms_version_id := terms.id;
    new.terms_snapshot := case when terms.id is null then null else jsonb_build_object(
      'version', terms.version, 'introduction', terms.introduction,
      'preamble', terms.preamble, 'clauses', terms.clauses, 'closing', terms.closing,
      'signatory_name', terms.signatory_name, 'signatory_title', terms.signatory_title) end;
  else
    -- The number may be corrected by hand, but not once the quotation is
    -- invoiced (invoices refer to it by number). Blank keeps the number.
    manual_number := nullif(btrim(coalesce(new.quote_number, '')), '');
    if manual_number is null or manual_number = old.quote_number then
      new.quote_number := old.quote_number;
    else
      if exists (select 1 from public.invoices i
                  where i.tenant_id = old.tenant_id and i.quotation_ref = old.quote_number) then
        raise exception 'This quotation has been invoiced, so its number cannot change.'
          using errcode = '23514';
      end if;
      new.quote_number := public.crm_check_quote_number(old.tenant_id, manual_number, old.id);
    end if;
    -- The rest of a quotation's identity never changes after it is created.
    new.tenant_id := old.tenant_id;
    new.created_by := old.created_by;
    new.creator_name := old.creator_name;
    new.created_at := old.created_at;
    -- Nor do the terms it was issued with.
    new.terms_version_id := old.terms_version_id;
    new.terms_snapshot := old.terms_snapshot;
  end if;

  select t.slug, t.legal_name into tenant_row from public.tenants t where t.id = new.tenant_id;
  new.operating_company := tenant_row.slug;
  new.company_name := coalesce(tenant_row.legal_name, new.company_name);

  if new.trn_number is not null and new.trn_number !~ '^[0-9]{15}$' then
    raise exception 'The company TRN must be 15 digits.' using errcode = '23514';
  end if;

  foreach section in array array['scope_items', 'exclusion_items'] loop
    entry := case section when 'scope_items' then new.scope_items else new.exclusion_items end;
    if jsonb_typeof(coalesce(entry, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(entry, '[]'::jsonb)) > 100 then
      raise exception 'Scope and exclusions can have at most 100 items each.' using errcode = '23514';
    end if;
  end loop;
  for entry in
    select value from jsonb_array_elements(coalesce(new.scope_items, '[]'::jsonb))
    union all
    select value from jsonb_array_elements(coalesce(new.exclusion_items, '[]'::jsonb))
  loop
    if jsonb_typeof(entry) <> 'object'
       or length(btrim(coalesce(entry->>'text', ''))) = 0
       or length(entry->>'text') > 2000
       or length(coalesce(entry->>'note', '')) > 1000 then
      raise exception 'Every scope and exclusion item needs text of at most 2000 characters.' using errcode = '23514';
    end if;
  end loop;
  new.scope_items := coalesce(new.scope_items, '[]'::jsonb);
  new.exclusion_items := coalesce(new.exclusion_items, '[]'::jsonb);

  if jsonb_typeof(new.line_items) <> 'array' or jsonb_array_length(new.line_items) = 0 then
    raise exception 'A quotation needs at least one line item.' using errcode = '23514';
  end if;
  if jsonb_array_length(new.line_items) > 200 then
    raise exception 'A quotation can have at most 200 line items.' using errcode = '23514';
  end if;

  for line in select value from jsonb_array_elements(new.line_items) loop
    if length(btrim(coalesce(line->>'description', ''))) = 0 then
      raise exception 'Every line item needs a description.' using errcode = '23514';
    end if;
    begin
      qty := (line->>'quantity')::numeric;
      price := (line->>'unit_price')::numeric;
    exception when others then
      raise exception 'Line item quantity and price must be numbers.' using errcode = '23514';
    end;
    if qty is null or qty <= 0 then
      raise exception 'Line item quantity must be more than 0.' using errcode = '23514';
    end if;
    if price is null or price < 0 then
      raise exception 'Line item price cannot be negative.' using errcode = '23514';
    end if;
    line_total := round(qty * price, 2);
    running := running + line_total;
    lines := lines || jsonb_build_array(line || jsonb_build_object('total', line_total));
  end loop;

  new.line_items := lines;
  new.subtotal := running;
  new.vat_rate := coalesce(new.vat_rate, 0.05);
  new.vat_amount := round(running * new.vat_rate, 2);
  new.total_amount := new.subtotal + new.vat_amount;

  -- Milestones: fixed amounts come first; percentages split what remains and
  -- must add up to 100%. With fixed amounts only, they must equal the total.
  if jsonb_typeof(coalesce(new.payment_milestones, '[]'::jsonb)) <> 'array' then
    raise exception 'Payment milestones must be a list.' using errcode = '23514';
  end if;
  if jsonb_array_length(coalesce(new.payment_milestones, '[]'::jsonb)) > 20 then
    raise exception 'A quotation can have at most 20 payment milestones.' using errcode = '23514';
  end if;
  for milestone in select value from jsonb_array_elements(coalesce(new.payment_milestones, '[]'::jsonb)) loop
    if length(coalesce(milestone->>'description', '')) > 500 then
      raise exception 'A payment milestone description can be at most 500 characters.' using errcode = '23514';
    end if;
    if nullif(milestone->>'due_date', '') is not null then
      begin
        perform (milestone->>'due_date')::date;
      exception when others then
        raise exception 'A payment milestone due date is not a valid date.' using errcode = '23514';
      end;
    end if;
    begin
      if coalesce(milestone->>'type', 'percentage') = 'fixed' then
        fixed_value := (milestone->>'fixed_amount')::numeric;
        if fixed_value is null or fixed_value < 0 then
          raise exception 'bad';
        end if;
        fixed_total := fixed_total + round(fixed_value, 2);
      else
        pct_total := pct_total + coalesce((milestone->>'percentage')::numeric, 0);
        pct_count := pct_count + 1;
      end if;
    exception when others then
      raise exception 'Payment milestone amounts must be numbers of 0 or more.' using errcode = '23514';
    end;
  end loop;
  if fixed_total > new.total_amount then
    raise exception 'Fixed payment milestones add up to more than the total.' using errcode = '23514';
  end if;
  remainder := new.total_amount - fixed_total;
  if pct_count > 0 and pct_total <> 100 then
    raise exception 'Payment milestones must add up to 100%%.' using errcode = '23514';
  end if;
  if pct_count = 0 and fixed_total > 0 and fixed_total <> new.total_amount then
    raise exception 'Fixed payment milestones must add up to the total.' using errcode = '23514';
  end if;
  for milestone in select value from jsonb_array_elements(coalesce(new.payment_milestones, '[]'::jsonb)) loop
    milestones := milestones || jsonb_build_array(milestone || jsonb_build_object(
      'amount', case when coalesce(milestone->>'type', 'percentage') = 'fixed'
                     then round((milestone->>'fixed_amount')::numeric, 2)
                     else round(remainder * coalesce((milestone->>'percentage')::numeric, 0) / 100, 2) end));
  end loop;
  new.payment_milestones := milestones;
  new.updated_at := now();
  return new;
end;
$function$;
