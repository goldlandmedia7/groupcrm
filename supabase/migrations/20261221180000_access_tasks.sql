-- Plain-language access: a catalogue of everyday tasks staff can request.
--
-- Pages need several permission keys at once (see a page = list + show + view;
-- Quotes checks quotes.* while its table checks quotations.*). Staff now ask
-- for a task ("See quotations"); approving it grants every key the task
-- includes. Admin powers (users, roles, settings, audit) are never tasks.

-- ---------------------------------------------------------------------------
-- 1. Task catalogue (public reference data, read-only for users)
-- ---------------------------------------------------------------------------
create table if not exists public.access_tasks (
  task_key text primary key references public.access_permissions (permission_key),
  label text not null check (length(trim(label)) between 3 and 80),
  area text not null check (length(trim(area)) between 3 and 60),
  includes text[] not null check (cardinality(includes) > 0),
  sort_order integer not null default 0,
  constraint access_tasks_includes_head check (task_key = any (includes))
);

alter table public.access_tasks enable row level security;
drop policy if exists access_tasks_read on public.access_tasks;
create policy access_tasks_read on public.access_tasks
  for select to authenticated using (true);
revoke all on public.access_tasks from anon, authenticated;
grant select on public.access_tasks to authenticated;

-- Seen together, "see X" is list + show + view.
create or replace function pg_temp.see(_module text) returns text[] language sql immutable as $$
  select array[_module || '.list', _module || '.show', _module || '.view'] $$;

truncate public.access_tasks;
insert into public.access_tasks (task_key, label, area, includes, sort_order) values
  -- Sales
  ('deals.list', 'See leads', 'Sales',
     pg_temp.see('deals') || pg_temp.see('deal_notes'), 10),
  ('deals.create', 'Add leads', 'Sales',
     pg_temp.see('deals') || pg_temp.see('deal_notes') || array['deals.create', 'deal_notes.create'], 11),
  ('deals.edit', 'Move and update leads', 'Sales',
     pg_temp.see('deals') || pg_temp.see('deal_notes') || array['deals.edit', 'deal_notes.create', 'deal_notes.edit'], 12),
  ('deals.export', 'Export leads', 'Sales',
     pg_temp.see('deals') || array['deals.export'], 13),
  ('companies.list', 'See organizations', 'Sales', pg_temp.see('companies'), 20),
  ('companies.create', 'Add organizations', 'Sales', pg_temp.see('companies') || array['companies.create'], 21),
  ('companies.edit', 'Change organizations', 'Sales', pg_temp.see('companies') || array['companies.edit'], 22),
  ('contacts.list', 'See contacts', 'Sales',
     pg_temp.see('contacts') || pg_temp.see('contact_notes'), 30),
  ('contacts.create', 'Add contacts', 'Sales',
     pg_temp.see('contacts') || pg_temp.see('contact_notes') || array['contacts.create', 'contact_notes.create'], 31),
  ('contacts.edit', 'Change contacts and their notes', 'Sales',
     pg_temp.see('contacts') || pg_temp.see('contact_notes') || array['contacts.edit', 'contact_notes.create', 'contact_notes.edit'], 32),
  ('contacts.export', 'Export contacts', 'Sales', pg_temp.see('contacts') || array['contacts.export'], 33),
  -- Projects and work
  ('projects.list', 'See projects', 'Projects and work', pg_temp.see('projects'), 40),
  ('projects.create', 'Create projects', 'Projects and work', pg_temp.see('projects') || array['projects.create'], 41),
  ('projects.edit', 'Update projects (stage, logs, documents, team)', 'Projects and work',
     pg_temp.see('projects') || array['projects.edit'], 42),
  ('tasks.list', 'See tasks and My Day', 'Projects and work', pg_temp.see('tasks') || pg_temp.see('my-day'), 50),
  ('tasks.create', 'Assign tasks to others', 'Projects and work',
     pg_temp.see('tasks') || pg_temp.see('my-day') || array['tasks.create'], 51),
  ('tasks.edit', 'Update and approve tasks', 'Projects and work',
     pg_temp.see('tasks') || pg_temp.see('my-day') || array['tasks.edit'], 52),
  ('daily_reports.list', 'See daily reports', 'Projects and work', pg_temp.see('daily_reports'), 53),
  -- Quotes and invoices
  ('quotes.list', 'See quotations', 'Quotes and invoices', pg_temp.see('quotes') || pg_temp.see('quotations'), 60),
  ('quotes.create', 'Create quotations', 'Quotes and invoices',
     pg_temp.see('quotes') || pg_temp.see('quotations') || array['quotes.create', 'quotations.create'], 61),
  ('quotes.edit', 'Change quotations and their status', 'Quotes and invoices',
     pg_temp.see('quotes') || pg_temp.see('quotations') || array['quotes.edit', 'quotations.edit'], 62),
  ('invoices.list', 'See invoices', 'Quotes and invoices', pg_temp.see('invoices'), 70),
  ('invoices.create', 'Issue invoices', 'Quotes and invoices', pg_temp.see('invoices') || array['invoices.create'], 71),
  ('invoices.edit', 'Record payments and update invoices', 'Quotes and invoices',
     pg_temp.see('invoices') || array['invoices.edit'], 72),
  -- Communication
  ('messages.list', 'Use Messages', 'Communication',
     pg_temp.see('messages') || pg_temp.see('conversations') || array['messages.create'], 80),
  ('conversations.create', 'Create channels and group chats', 'Communication',
     pg_temp.see('messages') || pg_temp.see('conversations') || array['messages.create', 'conversations.create', 'conversations.edit'], 81),
  ('meetings.list', 'See meetings', 'Communication', pg_temp.see('meetings'), 82),
  ('meetings.create', 'Schedule meetings', 'Communication',
     pg_temp.see('meetings') || array['meetings.create', 'meetings.edit'], 83),
  ('feed_posts.list', 'See the company Feed', 'Communication', pg_temp.see('feed_posts'), 84),
  ('feed_posts.create', 'Post on the Feed', 'Communication', pg_temp.see('feed_posts') || array['feed_posts.create'], 85),
  ('calls.create', 'Call colleagues', 'Communication', array['calls.create', 'calls.list'], 86),
  -- Reports and tools
  ('performance.list', 'See performance rankings', 'Reports and tools', pg_temp.see('performance'), 90),
  ('portals.list', 'See authority portals', 'Reports and tools', pg_temp.see('portals'), 91),
  ('portals.create', 'Add authority portals', 'Reports and tools',
     pg_temp.see('portals') || array['portals.create', 'portals.edit'], 92);

-- Every included key must exist, and no task may carry an admin power.
do $$
begin
  if exists (
    select 1 from public.access_tasks t, unnest(t.includes) k
     where not exists (select 1 from public.access_permissions p where p.permission_key = k)
  ) then
    raise exception 'access_tasks includes an unknown permission';
  end if;
  if exists (
    select 1 from public.access_tasks t, unnest(t.includes) k
     where public.crm_is_admin_grant(k) or split_part(k, '.', 1) in ('users', 'roles', 'configuration', 'audit')
  ) then
    raise exception 'access_tasks may not include administrator access';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Plain descriptions for every permission (role editor tooltips)
-- ---------------------------------------------------------------------------
with nouns(module, one, many) as (values
  ('audit', 'audit entry', 'the audit log'),
  ('calls', 'call', 'calls'),
  ('changelog', 'changelog entry', 'the changelog'),
  ('companies', 'organization', 'organizations'),
  ('configuration', 'setting', 'settings'),
  ('contact_notes', 'contact note', 'contact notes'),
  ('contacts', 'contact', 'contacts'),
  ('conversations', 'chat', 'chats and channels'),
  ('daily_reports', 'daily report', 'daily reports'),
  ('deal_notes', 'lead note', 'lead notes'),
  ('deals', 'lead', 'leads'),
  ('feed_posts', 'Feed post', 'Feed posts'),
  ('invoices', 'invoice', 'invoices'),
  ('leads', 'inbox lead', 'the lead inbox'),
  ('meetings', 'meeting', 'meetings'),
  ('messages', 'message', 'messages'),
  ('my-day', 'My Day item', 'My Day'),
  ('performance', 'performance score', 'performance rankings'),
  ('portals', 'authority portal', 'authority portals'),
  ('projects', 'project', 'projects'),
  ('quotations', 'quotation record', 'quotation records'),
  ('quotes', 'quotation', 'the Quotes page'),
  ('roles', 'role', 'roles'),
  ('sales', 'team member profile', 'team member profiles'),
  ('tags', 'tag', 'tags'),
  ('tasks', 'task', 'tasks'),
  ('users', 'user account', 'user accounts')
)
update public.access_permissions p
   set description = case p.action
     when 'list' then 'See the list of ' || n.many
     when 'show' then 'Open a ' || n.one
     when 'view' then 'View ' || n.many
     when 'create' then 'Add a ' || n.one
     when 'edit' then 'Change a ' || n.one
     when 'delete' then 'Delete a ' || n.one
     when 'export' then 'Export ' || n.many
     when 'manage' then 'Full control of ' || n.many
     else p.description end
  from nouns n
 where n.module = p.module
   -- Keep descriptions someone already wrote by hand (only replace the
   -- generated "Create audit" style ones).
   and (coalesce(p.description, '') = ''
     or p.description in (initcap(p.action) || ' ' || replace(p.module, '_', ' '),
                          initcap(p.action) || ' ' || p.module));

-- ---------------------------------------------------------------------------
-- 3. Requests name a task; approving grants the whole task
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_request_access(_tenant_id bigint, _permission_key text, _reason text, _requested_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := auth.uid();
  new_id bigint;
  approver record;
  task public.access_tasks%rowtype;
begin
  if caller is null or not exists (
    select 1 from public.sales s where s.user_id = caller and not coalesce(s.disabled, false)
      and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
  ) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if not public.crm_is_tenant_member(_tenant_id) then
    raise exception using errcode = '42501', message = 'You can only request access in your own company';
  end if;
  -- Staff ask for a task from the catalogue ("See quotations"), never a raw
  -- permission: tasks bundle every key a page needs and exclude admin powers.
  select * into task from public.access_tasks where task_key = _permission_key;
  if not found then
    raise exception using errcode = '22023', message = 'Choose access from the list';
  end if;
  if not exists (
    select 1 from unnest(task.includes) k
     where not public.crm_has_permission(caller, k, _tenant_id)
  ) then
    raise exception using errcode = '22023', message = 'You already have this access';
  end if;
  if _requested_until is not null and (_requested_until <= now() or _requested_until > now() + interval '180 days') then
    raise exception using errcode = '22023', message = 'Requested access must end within the next 180 days';
  end if;
  if (select count(*) from public.access_requests
       where requester_user_id = caller and created_at > now() - interval '1 day') >= 10 then
    raise exception using errcode = '54000', message = 'Too many requests today; try again tomorrow';
  end if;
  if exists (select 1 from public.access_requests
              where requester_user_id = caller and tenant_id = _tenant_id
                and permission_key = _permission_key and status = 'pending') then
    raise exception using errcode = '22023', message = 'You already have a pending request for this access';
  end if;
  insert into public.access_requests (tenant_id, requester_user_id, permission_key, reason, requested_until)
  values (_tenant_id, caller, _permission_key, trim(coalesce(_reason, '')), _requested_until)
  returning id into new_id;

  -- Approvers: everyone who can decide the request, mirroring
  -- crm_has_permission(user, 'users.manage', _tenant_id), which cannot be
  -- asked about another user from here: group administrators, plus live
  -- members of the company whose role grants users.manage or who hold an
  -- allow exception for it, minus anyone with a live deny exception
  -- (denials take precedence over role grants).
  for approver in
    with live_people as (
      select s.user_id, coalesce(s.administrator, false) as is_admin
        from public.sales s
       where s.user_id is not null and s.user_id <> caller
         and not coalesce(s.disabled, false)
         and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
    ),
    live_members as (
      select m.user_id, m.access_role_id from public.tenant_memberships m
       where m.tenant_id = _tenant_id and m.status = 'active'
         and public.crm_membership_live(m.effective_from, m.effective_to)
    ),
    overrides as (
      select distinct on (o.user_id) o.user_id, o.effect
        from public.user_permission_overrides o
       where o.permission_key = 'users.manage'
         and (o.tenant_id is null or o.tenant_id = _tenant_id)
         and (o.expires_at is null or o.expires_at > now())
       order by o.user_id, (o.tenant_id is not null) desc, o.created_at desc
    )
    select p.user_id from live_people p where p.is_admin
    union
    select p.user_id from live_people p
      join live_members m on m.user_id = p.user_id
      left join overrides o on o.user_id = p.user_id
     where coalesce(o.effect, '') <> 'deny'
       and (o.effect = 'allow' or exists (
             select 1 from public.access_role_permissions rp
              where rp.role_id = m.access_role_id
                and rp.permission_key = 'users.manage' and rp.allowed))
  loop
    perform public.crm_notify(_tenant_id, approver.user_id, caller, 'access_request',
      public.crm_person_name(caller) || ' requested access',
      task.label || ': ' || left(trim(_reason), 200),
      jsonb_build_object('request_id', new_id));
  end loop;
  return new_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.crm_decide_access_request(_actor_id uuid, _request_id bigint, _approve boolean, _note text, _granted_until timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  req public.access_requests%rowtype;
  grant_scope text;
  task public.access_tasks%rowtype;
  grant_keys text[];
  granted text[] := '{}';
  k text;
  what text;
  clean_note text := nullif(trim(coalesce(_note, '')), '');
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  select * into req from public.access_requests where id = _request_id for update;
  if not found or req.status <> 'pending' then
    raise exception using errcode = 'P0002', message = 'This request is no longer pending';
  end if;
  if req.requester_user_id = _actor_id then
    raise exception using errcode = '42501', message = 'You cannot decide your own request';
  end if;
  if not public.crm_has_permission(_actor_id, 'users.manage', req.tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied for this company';
  end if;
  select * into task from public.access_tasks where task_key = req.permission_key;
  -- Older requests made before tasks existed name a single permission.
  grant_keys := case when found then task.includes else array[req.permission_key] end;
  what := coalesce(task.label, req.permission_key);
  if not _approve and length(coalesce(clean_note, '')) < 3 then
    raise exception using errcode = '22023', message = 'Explain why the request is declined';
  end if;
  if _approve then
    if _granted_until is not null and (_granted_until <= now() or _granted_until > now() + interval '180 days') then
      raise exception using errcode = '22023', message = 'Granted access must end within the next 180 days';
    end if;
    if exists (select 1 from unnest(grant_keys) g
                where not public.crm_has_permission(_actor_id, g, req.tenant_id)) then
      raise exception using errcode = '42501',
        message = 'You can only approve access you have yourself: ' || what;
    end if;
    foreach k in array grant_keys loop
      -- A key held through the role already is left alone: an "own records"
      -- exception on top of it would narrow what the role gives.
      continue when public.crm_has_permission(req.requester_user_id, k, req.tenant_id);
      grant_scope := case when public.crm_record_scoped_module(k) then 'own' else 'tenant' end;
      perform public.crm_save_user_permission_override(
        _actor_id, req.requester_user_id, req.tenant_id, k, 'allow', grant_scope,
        'Access request #' || req.id || ': ' || left(req.reason, 400), _granted_until);
      granted := granted || k;
    end loop;
  end if;
  update public.access_requests
     set status = case when _approve then 'approved' else 'rejected' end,
         decided_by = _actor_id, decided_at = now(), decision_note = clean_note,
         granted_until = case when _approve then _granted_until end
   where id = _request_id;
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (_actor_id, req.requester_user_id, req.tenant_id,
          case when _approve then 'access_request.approved' else 'access_request.rejected' end,
          jsonb_build_object('request_id', req.id, 'permission_key', req.permission_key,
                             'task', what, 'granted_keys', to_jsonb(granted),
                             'granted_until', _granted_until, 'note', clean_note));
  perform public.crm_notify(req.tenant_id, req.requester_user_id, _actor_id, 'access_request',
    case when _approve then 'Your access request was approved' else 'Your access request was declined' end,
    what || coalesce(': ' || clean_note, ''),
    jsonb_build_object('request_id', req.id));
  return true;
end;
$function$;
