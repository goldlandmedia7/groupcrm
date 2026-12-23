-- Master quotation terms and project-specific quotation sections.
--
-- * Each operating company has one master "General terms & conditions"
--   template, kept as numbered versions: at most one draft and one published
--   version per company; older published versions become archived.
-- * Only holders of the new "quotation_terms.manage" permission (Super Admin
--   group-wide, Company Admin in their company by default) edit the draft and
--   publish it. Published and archived versions never change.
-- * A new quotation gets a frozen copy (terms_snapshot) of its company's
--   published version, set by the server. Editing a quotation never changes
--   that copy, so a quotation keeps the terms it was issued with.
-- * Scope of works and exclusions are per-quotation lists; payment milestones
--   may be a percentage or a fixed amount. Nothing is copied from earlier
--   quotations. Commonly used items can be saved as suggestions.
-- * Goldland's published version 1 is seeded from its approved quotation
--   wording (spelling tidied, meaning unchanged).

-- ---------------------------------------------------------------------------
-- Permission
-- ---------------------------------------------------------------------------

insert into public.access_permissions (permission_key, module, action, description)
values ('quotation_terms.manage', 'quotation_terms', 'manage',
        'Edit and publish the master quotation terms')
on conflict (permission_key) do nothing;

insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope)
select r.id, 'quotation_terms.manage', true,
       case when r.role_key = 'super_admin' then 'group' else 'tenant' end
from public.access_roles r
where r.tenant_id is null
  and r.role_key in ('super_admin', 'company_admin')
on conflict (role_id, permission_key) do nothing;

create or replace function public.crm_can_manage_quotation_terms(_tenant_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.crm_is_admin()
      or (public.crm_is_tenant_member(_tenant_id)
          and public.crm_has_permission((select auth.uid()), 'quotation_terms.manage', _tenant_id));
$$;

revoke all on function public.crm_can_manage_quotation_terms(bigint) from public, anon;
grant execute on function public.crm_can_manage_quotation_terms(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Master terms versions
-- ---------------------------------------------------------------------------

create table if not exists public.quotation_terms_versions (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  version integer not null,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  introduction text not null default '' check (length(introduction) <= 2000),
  preamble text not null default '' check (length(preamble) <= 2000),
  clauses jsonb not null default '[]'::jsonb check (jsonb_typeof(clauses) = 'array'),
  closing text not null default '' check (length(closing) <= 2000),
  signatory_name text not null default '' check (length(signatory_name) <= 120),
  signatory_title text not null default '' check (length(signatory_title) <= 120),
  change_note text check (change_note is null or length(change_note) <= 500),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, version)
);

create unique index if not exists quotation_terms_one_published
  on public.quotation_terms_versions (tenant_id) where status = 'published';
create unique index if not exists quotation_terms_one_draft
  on public.quotation_terms_versions (tenant_id) where status = 'draft';

create or replace function public.crm_quotation_terms_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  clause jsonb;
  item jsonb;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('crm-quote-terms:' || new.tenant_id, 0));
    select coalesce(max(v.version), 0) + 1 into new.version
      from public.quotation_terms_versions v where v.tenant_id = new.tenant_id;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.tenant_id := old.tenant_id;
    new.version := old.version;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if old.status <> 'draft' and (
         new.introduction is distinct from old.introduction
      or new.preamble is distinct from old.preamble
      or new.clauses is distinct from old.clauses
      or new.closing is distinct from old.closing
      or new.signatory_name is distinct from old.signatory_name
      or new.signatory_title is distinct from old.signatory_title) then
      raise exception using errcode = '23514',
        message = 'A published version cannot be changed. Edit the draft and publish it instead.';
    end if;
  end if;

  if jsonb_array_length(new.clauses) > 60 then
    raise exception using errcode = '23514', message = 'The terms can have at most 60 clauses.';
  end if;
  for clause in select value from jsonb_array_elements(new.clauses) loop
    if jsonb_typeof(clause) <> 'object'
       or length(btrim(coalesce(clause->>'text', ''))) = 0
       or length(clause->>'text') > 2000 then
      raise exception using errcode = '23514',
        message = 'Every clause needs text of at most 2000 characters.';
    end if;
    if clause ? 'items' then
      if jsonb_typeof(clause->'items') <> 'array' or jsonb_array_length(clause->'items') > 20 then
        raise exception using errcode = '23514',
          message = 'A clause can have at most 20 sub-points.';
      end if;
      for item in select value from jsonb_array_elements(clause->'items') loop
        if jsonb_typeof(item) <> 'string' or length(btrim(item #>> '{}')) = 0
           or length(item #>> '{}') > 1000 then
          raise exception using errcode = '23514',
            message = 'Every sub-point needs text of at most 1000 characters.';
        end if;
      end loop;
    end if;
  end loop;

  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists crm_quotation_terms_10_prepare on public.quotation_terms_versions;
create trigger crm_quotation_terms_10_prepare
  before insert or update on public.quotation_terms_versions
  for each row execute function public.crm_quotation_terms_prepare();

alter table public.quotation_terms_versions enable row level security;
revoke all on public.quotation_terms_versions from public, anon, authenticated;
grant select, delete on public.quotation_terms_versions to authenticated;
-- Status, version and authorship are server-controlled: never writable here.
grant insert (tenant_id, introduction, preamble, clauses, closing,
              signatory_name, signatory_title, change_note)
  on public.quotation_terms_versions to authenticated;
grant update (introduction, preamble, clauses, closing,
              signatory_name, signatory_title, change_note)
  on public.quotation_terms_versions to authenticated;
grant all on public.quotation_terms_versions to service_role;

drop policy if exists quotation_terms_read on public.quotation_terms_versions;
create policy quotation_terms_read on public.quotation_terms_versions
  for select to authenticated
  using (
    public.crm_can_manage_quotation_terms(tenant_id)
    or (status <> 'draft' and (
         public.crm_is_admin()
      or (public.crm_is_tenant_member(tenant_id) and (
             public.crm_has_permission((select auth.uid()), 'quotations.list', tenant_id)
          or public.crm_has_permission((select auth.uid()), 'quotations.view', tenant_id)
          or public.crm_has_permission((select auth.uid()), 'quotations.create', tenant_id)))))
  );

drop policy if exists quotation_terms_insert on public.quotation_terms_versions;
create policy quotation_terms_insert on public.quotation_terms_versions
  for insert to authenticated
  with check (status = 'draft' and public.crm_can_manage_quotation_terms(tenant_id));

drop policy if exists quotation_terms_update on public.quotation_terms_versions;
create policy quotation_terms_update on public.quotation_terms_versions
  for update to authenticated
  using (status = 'draft' and public.crm_can_manage_quotation_terms(tenant_id))
  with check (status = 'draft' and public.crm_can_manage_quotation_terms(tenant_id));

drop policy if exists quotation_terms_delete on public.quotation_terms_versions;
create policy quotation_terms_delete on public.quotation_terms_versions
  for delete to authenticated
  using (status = 'draft' and public.crm_can_manage_quotation_terms(tenant_id));

-- Publishes a draft: the current published version becomes archived.
create or replace function public.crm_publish_quotation_terms(_version_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  draft record;
  previous_version integer;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in first.';
  end if;
  select * into draft from public.quotation_terms_versions v where v.id = _version_id;
  if draft.id is null or not public.crm_can_manage_quotation_terms(draft.tenant_id) then
    raise exception using errcode = '42501',
      message = 'You do not have permission to publish the quotation terms.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('crm-quote-terms:' || draft.tenant_id, 0));
  select * into draft from public.quotation_terms_versions v where v.id = _version_id for update;
  if draft.status <> 'draft' then
    raise exception using errcode = '23514', message = 'Only a draft can be published.';
  end if;
  if jsonb_array_length(draft.clauses) = 0 then
    raise exception using errcode = '23514', message = 'Add at least one clause before publishing.';
  end if;

  update public.quotation_terms_versions v
     set status = 'archived'
   where v.tenant_id = draft.tenant_id and v.status = 'published'
  returning v.version into previous_version;

  update public.quotation_terms_versions v
     set status = 'published', published_by = auth.uid(), published_at = now()
   where v.id = draft.id;

  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (auth.uid(), draft.tenant_id, 'quotation_terms.published',
          jsonb_build_object('version_id', draft.id, 'version', draft.version,
                             'replaces_version', previous_version,
                             'change_note', draft.change_note));
  return draft.id;
end;
$$;

-- Copies a published or archived version into the draft (made if missing).
create or replace function public.crm_restore_quotation_terms(_version_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  source record;
  draft_id bigint;
  note text;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in first.';
  end if;
  select * into source from public.quotation_terms_versions v where v.id = _version_id;
  if source.id is null or not public.crm_can_manage_quotation_terms(source.tenant_id) then
    raise exception using errcode = '42501',
      message = 'You do not have permission to change the quotation terms.';
  end if;
  if source.status = 'draft' then
    raise exception using errcode = '23514', message = 'Choose a published or earlier version to restore.';
  end if;
  note := format('Restored from version %s', source.version);

  perform pg_advisory_xact_lock(hashtextextended('crm-quote-terms:' || source.tenant_id, 0));
  update public.quotation_terms_versions v
     set introduction = source.introduction, preamble = source.preamble,
         clauses = source.clauses, closing = source.closing,
         signatory_name = source.signatory_name, signatory_title = source.signatory_title,
         change_note = note
   where v.tenant_id = source.tenant_id and v.status = 'draft'
  returning v.id into draft_id;
  if draft_id is null then
    insert into public.quotation_terms_versions
      (tenant_id, introduction, preamble, clauses, closing, signatory_name, signatory_title, change_note)
    values (source.tenant_id, source.introduction, source.preamble, source.clauses, source.closing,
            source.signatory_name, source.signatory_title, note)
    returning id into draft_id;
  end if;

  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (auth.uid(), source.tenant_id, 'quotation_terms.restored',
          jsonb_build_object('from_version', source.version, 'draft_id', draft_id));
  return draft_id;
end;
$$;

revoke all on function public.crm_publish_quotation_terms(bigint) from public, anon;
revoke all on function public.crm_restore_quotation_terms(bigint) from public, anon;
grant execute on function public.crm_publish_quotation_terms(bigint) to authenticated;
grant execute on function public.crm_restore_quotation_terms(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Reusable suggestions (never inserted automatically)
-- ---------------------------------------------------------------------------

create table if not exists public.quotation_snippets (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  kind text not null check (kind in ('scope', 'exclusion')),
  text text not null check (length(btrim(text)) between 1 and 2000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, kind, text)
);

alter table public.quotation_snippets enable row level security;
revoke all on public.quotation_snippets from public, anon, authenticated;
grant select, delete on public.quotation_snippets to authenticated;
grant insert (tenant_id, kind, text) on public.quotation_snippets to authenticated;
grant all on public.quotation_snippets to service_role;

drop policy if exists quotation_snippets_read on public.quotation_snippets;
create policy quotation_snippets_read on public.quotation_snippets
  for select to authenticated
  using (public.crm_is_admin()
      or (public.crm_is_tenant_member(tenant_id) and (
             public.crm_has_permission((select auth.uid()), 'quotations.create', tenant_id)
          or public.crm_has_permission((select auth.uid()), 'quotations.edit', tenant_id))));

drop policy if exists quotation_snippets_insert on public.quotation_snippets;
create policy quotation_snippets_insert on public.quotation_snippets
  for insert to authenticated
  with check (created_by = (select auth.uid())
    and (public.crm_is_admin()
      or (public.crm_is_tenant_member(tenant_id) and (
             public.crm_has_permission((select auth.uid()), 'quotations.create', tenant_id)
          or public.crm_has_permission((select auth.uid()), 'quotations.edit', tenant_id)))));

drop policy if exists quotation_snippets_delete on public.quotation_snippets;
create policy quotation_snippets_delete on public.quotation_snippets
  for delete to authenticated
  using (created_by = (select auth.uid()) or public.crm_can_manage_quotation_terms(tenant_id));

-- ---------------------------------------------------------------------------
-- Quotation columns
-- ---------------------------------------------------------------------------

alter table public.quotations
  add column if not exists project_location text
    check (project_location is null or length(project_location) <= 200),
  add column if not exists project_category text
    check (project_category is null or length(project_category) <= 100),
  add column if not exists scope_title text
    check (scope_title is null or length(scope_title) <= 200),
  add column if not exists scope_style text not null default 'bullet'
    check (scope_style in ('bullet', 'numbered')),
  add column if not exists scope_items jsonb not null default '[]'::jsonb,
  add column if not exists exclusion_items jsonb not null default '[]'::jsonb,
  add column if not exists terms_version_id bigint
    references public.quotation_terms_versions(id) on delete restrict,
  add column if not exists terms_snapshot jsonb;

-- Live body of crm_quotations_prepare, plus: section lists, fixed-amount
-- milestones and the terms snapshot.
create or replace function public.crm_quotations_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.creator_name := coalesce(public.crm_person_name(new.created_by), new.creator_name);
    new.issue_date := coalesce(new.issue_date, current_date);
    -- Always server-assigned: the browser used to invent random numbers.
    new.quote_number := public.crm_next_document_number(
      'QT', new.tenant_id, to_char(new.issue_date, 'YYYY'));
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
    -- Identity of a quotation never changes after it is created.
    new.quote_number := old.quote_number;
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
$$;

-- ---------------------------------------------------------------------------
-- Goldland's approved terms as published version 1
-- ---------------------------------------------------------------------------

insert into public.quotation_terms_versions
  (tenant_id, introduction, preamble, clauses, closing, signatory_name, signatory_title, change_note)
select t.id,
  'As per your requirement, we are pleased to have the opportunity of submitting our best offer for the above-mentioned project.',
  'Please note the points below for your knowledge. We have the right to hold or cancel the project if the client does not comply with the terms and conditions below.',
  jsonb_build_array(
    jsonb_build_object('id', 'gt-1', 'text', 'To apply for certificates:', 'items', jsonb_build_array(
      'The appointed fire contractor schedules the DCD inspection.',
      'The client needs to provide all mandatory documents or attend the DCD inspection.')),
    jsonb_build_object('id', 'gt-2', 'text', 'It is illegal to commence works at the site before getting the authorities'' approval, or to occupy the premises without the authorities'' completion.'),
    jsonb_build_object('id', 'gt-3', 'text', 'We have been appointed for obtaining a fit-out permit and drawing approvals. All fit-out execution (MEP, civil works and other related works) in this project will be executed and undertaken by the client.'),
    jsonb_build_object('id', 'gt-4', 'text', 'Payment for existing copies of drawings is excluded from this quote. We will share the link at that time, and the client can pay the authority directly.'),
    jsonb_build_object('id', 'gt-5', 'text', 'We will not be liable or responsible for any performance in construction activity, any penalty or violation, job quality and duration, any commercial terms and payments agreed between the contractors, site safety, or the landlord.'),
    jsonb_build_object('id', 'gt-6', 'text', 'If any penalty or fine occurs due to any authority or other violations, we will not be responsible; the client should take all required corrective action immediately and bear all the costs for it.'),
    jsonb_build_object('id', 'gt-7', 'text', 'Any additional service will be charged extra (consultation, supervision, revisions, modifications, exceptions, simple adjustments, site visits, etc.). The advance payment will not be refunded, except for issues on our side after preparation of the layouts.'),
    jsonb_build_object('id', 'gt-8', 'text', 'The client should pay us all authority payments on time.'),
    jsonb_build_object('id', 'gt-9', 'text', 'It is the client''s responsibility to make sure that their execution contractors know and follow the authorities'' standard rules and requirements, and provide the necessary certification related to execution requirements.')
  ),
  E'Our quotation is as per your requirement; any additional works will be charged extra. We look forward to your kind consideration and early response to our quotation.\n\nIf you require any clarification or other information, please feel free to contact us.',
  '', 'Manager',
  'Initial terms from the approved Goldland quotation wording'
from public.tenants t
where t.slug = 'goldland'
  and not exists (select 1 from public.quotation_terms_versions v where v.tenant_id = t.id);

update public.quotation_terms_versions v
   set status = 'published', published_at = now()
  from public.tenants t
 where t.id = v.tenant_id and t.slug = 'goldland' and v.version = 1 and v.status = 'draft'
   and not exists (select 1 from public.quotation_terms_versions p
                    where p.tenant_id = v.tenant_id and p.status = 'published');
