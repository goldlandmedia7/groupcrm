--
-- Functions
-- This file declares all PL/pgSQL functions in the public schema.
--

CREATE OR REPLACE FUNCTION "public"."cleanup_note_attachments"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    DECLARE
      payload jsonb;
      request_headers jsonb;
      auth_header text;
    BEGIN
      request_headers := coalesce(
        nullif(current_setting('request.headers', true), '')::jsonb,
        '{}'::jsonb
      );
      auth_header := request_headers ->> 'authorization';

      IF auth_header IS NULL OR auth_header = '' THEN
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;

        RETURN NEW;
      END IF;

      payload := jsonb_build_object(
        'old_record', OLD,
        'record', NEW,
        'type', TG_OP
      );

      PERFORM net.http_post(
        url := public.get_note_attachments_function_url(),
        body := payload,
        params := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type',
          'application/json',
          'Authorization',
          auth_header
        ),
        timeout_milliseconds := 10000
      );

      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;

      RETURN NEW;
    END;
    $$;

CREATE OR REPLACE FUNCTION "public"."get_avatar_for_email"("email" "text") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare email_hash text;
declare gravatar_url text;
declare gravatar_status int8;
declare email_domain text;
declare favicon_url text;
declare domain_status int8;

begin
    -- Try to fetch a gravatar image
    email_hash = encode(extensions.digest(email, 'sha256'), 'hex');
    gravatar_url = concat('https://www.gravatar.com/avatar/', email_hash, '?d=404');

    select status from extensions.http_get(gravatar_url) into gravatar_status;

    if gravatar_status = 200 then
        return gravatar_url;
    end if;

    -- Fallback to email's domain favicon if not excluded
    email_domain = split_part(email, '@', 2);
    return get_domain_favicon(email_domain);
exception
    when others then
        return 'ERROR';
end;
$$;

CREATE OR REPLACE FUNCTION "public"."get_domain_favicon"("domain_name" "text") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare domain_status int8;

begin
    if exists (select from favicons_excluded_domains as fav where fav.domain = domain_name) then
        return null;
    end if;

    return concat(
        'https://favicon.show/',
        (regexp_matches(domain_name, '^(?:https?:\/\/)?(?:[^@\/\n]+@)?(?:www\.)?([^:\/?\n]+)', 'i'))[1]
    );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."get_note_attachments_function_url"() RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
    DECLARE
      issuer text;
      function_url text;
    BEGIN
      issuer := coalesce(
        nullif(current_setting('request.jwt.claim.iss', true), ''),
        (
          coalesce(
            nullif(current_setting('request.jwt.claims', true), ''),
            '{}'
          )::jsonb ->> 'iss'
        )
      );
      issuer := nullif(issuer, '');
      IF issuer IS NOT NULL THEN
        issuer := rtrim(issuer, '/');
        IF right(issuer, 8) = '/auth/v1' THEN
          function_url :=
            left(issuer, length(issuer) - 8) || '/functions/v1/delete_note_attachments';

          IF function_url LIKE 'http://127.0.0.1:%' THEN
            RETURN replace(
              function_url,
              'http://127.0.0.1:',
              'http://host.docker.internal:'
            );
          END IF;

          IF function_url LIKE 'http://localhost:%' THEN
            RETURN replace(
              function_url,
              'http://localhost:',
              'http://host.docker.internal:'
            );
          END IF;

          RETURN function_url;
        END IF;
      END IF;

      RETURN 'http://host.docker.internal:54321/functions/v1/delete_note_attachments';
    END;
    $$;

CREATE OR REPLACE FUNCTION "public"."get_user_id_by_email"("email" "text") RETURNS TABLE("id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
BEGIN
  RETURN QUERY SELECT au.id FROM auth.users au WHERE au.email = $1;
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."handle_company_saved"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare company_logo text;

begin
    if new.logo is not null then
        return new;
    end if;

    company_logo = get_domain_favicon(new.website);
    if company_logo is null then
        return new;
    end if;

    new.logo = concat('{"src":"', company_logo, '","title":"Company favicon"}');
    return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."handle_contact_note_created_or_updated"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  update public.contacts set last_seen = new.date where contacts.id = new.contact_id and contacts.last_seen < new.date;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."handle_contact_saved"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$declare contact_avatar text;
declare emails_length int8;
declare item jsonb;

begin
    if new.avatar is not null then
        return new;
    end if;

    if tg_op = 'UPDATE' and new.email_jsonb is not distinct from old.email_jsonb then
        return new;
    end if;

    select coalesce(jsonb_array_length(new.email_jsonb), 0) into emails_length;

    if emails_length = 0 then
        return new;
    end if;

    for item in select jsonb_array_elements(new.email_jsonb)
    loop
        select public.get_avatar_for_email(item->>'email') into contact_avatar;
        if (contact_avatar is not null) then
            exit;
        end if;
    end loop;

    if contact_avatar is null then
        return new;
    end if;

    new.avatar = concat('{"src":"', contact_avatar, '"}');
    return new;
end;$$;

CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  sales_count int;
begin
  select count(id) into sales_count
  from public.sales;

  delete from public.user_invitations where user_id = new.id;
  if sales_count > 0 and not found and not new.is_sso_user then
    raise exception 'Sign up is not allowed';
  end if;

  insert into public.sales (first_name, last_name, email, user_id, administrator)
  values (
    coalesce(new.raw_user_meta_data ->> 'first_name', new.raw_user_meta_data -> 'custom_claims' ->> 'first_name', 'Pending'),
    coalesce(new.raw_user_meta_data ->> 'last_name', new.raw_user_meta_data -> 'custom_claims' ->> 'last_name', 'Pending'),
    new.email,
    new.id,
    case when sales_count > 0 then FALSE else TRUE end
  );
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."handle_tag_deleted"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  update public.contacts set tags = array_remove(tags, old.id) where tags @> array[old.id];
  return old;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."handle_update_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  update public.sales
  set
    first_name = coalesce(new.raw_user_meta_data ->> 'first_name', new.raw_user_meta_data -> 'custom_claims' ->> 'first_name', 'Pending'),
    last_name = coalesce(new.raw_user_meta_data ->> 'last_name', new.raw_user_meta_data -> 'custom_claims' ->> 'last_name', 'Pending'),
    email = new.email
  where user_id = new.id;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  return exists (
    select 1 from public.sales where user_id = auth.uid() and administrator = true
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."merge_contacts"("loser_id" bigint, "winner_id" bigint) RETURNS bigint
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  winner_contact contacts%ROWTYPE;
  loser_contact contacts%ROWTYPE;
  deal_record RECORD;
  merged_emails jsonb;
  merged_phones jsonb;
  merged_tags bigint[];
  winner_emails jsonb;
  loser_emails jsonb;
  winner_phones jsonb;
  loser_phones jsonb;
  email_map jsonb;
  phone_map jsonb;
BEGIN
  -- Fetch both contacts
  SELECT * INTO winner_contact FROM contacts WHERE id = winner_id;
  SELECT * INTO loser_contact FROM contacts WHERE id = loser_id;

  IF winner_contact IS NULL OR loser_contact IS NULL THEN
    RAISE EXCEPTION 'Contact not found';
  END IF;

  -- 1. Reassign tasks from loser to winner
  UPDATE tasks SET contact_id = winner_id WHERE contact_id = loser_id;

  -- 2. Reassign contact notes from loser to winner
  UPDATE contact_notes SET contact_id = winner_id WHERE contact_id = loser_id;

  -- 3. Update deals - replace loser with winner in contact_ids array
  FOR deal_record IN
    SELECT id, contact_ids
    FROM deals
    WHERE contact_ids @> ARRAY[loser_id]
  LOOP
    UPDATE deals
    SET contact_ids = (
      SELECT ARRAY(
        SELECT DISTINCT unnest(
          array_remove(deal_record.contact_ids, loser_id) || ARRAY[winner_id]
        )
      )
    )
    WHERE id = deal_record.id;
  END LOOP;

  -- 4. Merge contact data

  -- Get email arrays
  winner_emails := COALESCE(winner_contact.email_jsonb, '[]'::jsonb);
  loser_emails := COALESCE(loser_contact.email_jsonb, '[]'::jsonb);

  -- Merge emails with deduplication by email address
  -- Build a map of email -> email object, then convert back to array
  email_map := '{}'::jsonb;

  -- Add winner emails to map
  IF jsonb_array_length(winner_emails) > 0 THEN
    FOR i IN 0..jsonb_array_length(winner_emails)-1 LOOP
      email_map := email_map || jsonb_build_object(
        winner_emails->i->>'email',
        winner_emails->i
      );
    END LOOP;
  END IF;

  -- Add loser emails to map (won't overwrite existing keys)
  IF jsonb_array_length(loser_emails) > 0 THEN
    FOR i IN 0..jsonb_array_length(loser_emails)-1 LOOP
      IF NOT email_map ? (loser_emails->i->>'email') THEN
        email_map := email_map || jsonb_build_object(
          loser_emails->i->>'email',
          loser_emails->i
        );
      END IF;
    END LOOP;
  END IF;

  -- Convert map back to array
  merged_emails := (SELECT jsonb_agg(value) FROM jsonb_each(email_map));
  merged_emails := COALESCE(merged_emails, '[]'::jsonb);

  -- Get phone arrays
  winner_phones := COALESCE(winner_contact.phone_jsonb, '[]'::jsonb);
  loser_phones := COALESCE(loser_contact.phone_jsonb, '[]'::jsonb);

  -- Merge phones with deduplication by number
  phone_map := '{}'::jsonb;

  -- Add winner phones to map
  IF jsonb_array_length(winner_phones) > 0 THEN
    FOR i IN 0..jsonb_array_length(winner_phones)-1 LOOP
      phone_map := phone_map || jsonb_build_object(
        winner_phones->i->>'number',
        winner_phones->i
      );
    END LOOP;
  END IF;

  -- Add loser phones to map (won't overwrite existing keys)
  IF jsonb_array_length(loser_phones) > 0 THEN
    FOR i IN 0..jsonb_array_length(loser_phones)-1 LOOP
      IF NOT phone_map ? (loser_phones->i->>'number') THEN
        phone_map := phone_map || jsonb_build_object(
          loser_phones->i->>'number',
          loser_phones->i
        );
      END IF;
    END LOOP;
  END IF;

  -- Convert map back to array
  merged_phones := (SELECT jsonb_agg(value) FROM jsonb_each(phone_map));
  merged_phones := COALESCE(merged_phones, '[]'::jsonb);

  -- Merge tags (remove duplicates)
  merged_tags := ARRAY(
    SELECT DISTINCT unnest(
      COALESCE(winner_contact.tags, ARRAY[]::bigint[]) ||
      COALESCE(loser_contact.tags, ARRAY[]::bigint[])
    )
  );

  -- 5. Update winner with merged data
  UPDATE contacts SET
    avatar = COALESCE(winner_contact.avatar, loser_contact.avatar),
    gender = COALESCE(winner_contact.gender, loser_contact.gender),
    first_name = COALESCE(winner_contact.first_name, loser_contact.first_name),
    last_name = COALESCE(winner_contact.last_name, loser_contact.last_name),
    title = COALESCE(winner_contact.title, loser_contact.title),
    company_id = COALESCE(winner_contact.company_id, loser_contact.company_id),
    email_jsonb = merged_emails,
    phone_jsonb = merged_phones,
    linkedin_url = COALESCE(winner_contact.linkedin_url, loser_contact.linkedin_url),
    background = COALESCE(winner_contact.background, loser_contact.background),
    has_newsletter = COALESCE(winner_contact.has_newsletter, loser_contact.has_newsletter),
    first_seen = LEAST(COALESCE(winner_contact.first_seen, loser_contact.first_seen), COALESCE(loser_contact.first_seen, winner_contact.first_seen)),
    last_seen = GREATEST(COALESCE(winner_contact.last_seen, loser_contact.last_seen), COALESCE(loser_contact.last_seen, winner_contact.last_seen)),
    sales_id = COALESCE(winner_contact.sales_id, loser_contact.sales_id),
    tags = merged_tags
  WHERE id = winner_id;

  -- 6. Delete loser contact
  DELETE FROM contacts WHERE id = loser_id;

  RETURN winner_id;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."lowercase_email_jsonb"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.email_jsonb IS NOT NULL THEN
    NEW.email_jsonb = COALESCE((
      SELECT jsonb_agg(
        jsonb_set(elem, '{email}', to_jsonb(LOWER(elem->>'email')))
      )
      FROM jsonb_array_elements(NEW.email_jsonb) AS elem
    ), '[]'::jsonb);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."set_sales_id_default"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.sales_id IS NULL THEN
    SELECT id INTO NEW.sales_id FROM sales WHERE user_id = auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."auth_company_ids"() RETURNS setof bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
    RETURN QUERY
    SELECT organization_id
    FROM public.user_company_memberships
    WHERE user_id = auth.uid()
      AND status = 'approved'
      AND (NOT is_temporary OR (is_temporary AND effective_from <= now() AND effective_to >= now()));
END;
$$;

CREATE OR REPLACE FUNCTION "public"."has_role"("company_id" bigint, "role_name" text) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
    RETURN exists (
        select 1
        from public.tenant_memberships ucm
        join public.roles r on ucm.role_id = r.id
        where ucm.sales_id = auth.uid()
          and ucm.tenant_id = $1
          and r.key = $2
          and ucm.status = 'active'
    );
END;
$$;

CREATE OR REPLACE FUNCTION "public"."private_is_member"("tenant_id" bigint) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
    RETURN exists (
        select 1
        from public.tenant_memberships ucm
        left join public.roles r on ucm.role_id = r.id
        where ucm.user_id = auth.uid()
          and (ucm.tenant_id = $1 or r.scope = 'group')
          and ucm.status = 'active'
    );
END;
$$;

CREATE OR REPLACE FUNCTION "public"."private_can"("tenant_id" bigint, "entity" text, "action" text) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
    RETURN exists (
        select 1
        from public.role_permissions rp
        join public.roles r on rp.role_id = r.id
        where (r.scope in ('tenant', 'group') or rp.scope in ('tenant', 'group'))
        and rp.role_id in (
            select ucm.role_id
            from public.tenant_memberships ucm
            left join public.roles rm on ucm.role_id = rm.id
            where ucm.user_id = auth.uid()
              and (ucm.tenant_id = $1 or rm.scope = 'group')
              and ucm.status = 'active'
        )
        and rp.permission_id = (
            select p.id from public.permissions p where p.entity = entity and p.action = action
        )
    );
END;
$$;

CREATE OR REPLACE FUNCTION "public"."private_require_aal2"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
    -- Check if the user has MFA (aal2) enabled in their JWT claims
    -- Privileged roles (MD/Operations, Admin, Group IT) must have aal2=true in their session
    return not exists (
        select 1
        from public.tenant_memberships ucm
        join public.roles r on ucm.role_id = r.id
        where ucm.user_id = auth.uid()
          and ucm.tenant_id = (
            select tenant_id from public.sales where user_id = auth.uid() limit 1
          )
          and r.mfa_required = true
          and ucm.status = 'active'
          and not exists (
            select 1 from auth.users au where au.id = auth.uid() and au.app_meta_data ->> 'mfa' = 'true'
          )
    );
END;
$$;

-- Canonical access decision used by the access module and new RLS policies.
CREATE OR REPLACE FUNCTION public.crm_has_permission(
    _user_id uuid, _permission_key text, _tenant_id bigint DEFAULT NULL
) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE override_effect text;
BEGIN
    IF auth.role() <> 'service_role' AND _user_id IS DISTINCT FROM auth.uid() THEN
        RETURN false;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.sales s WHERE s.user_id = _user_id
          AND NOT coalesce(s.disabled, false) AND coalesce(s.status, 'active') = 'active'
          AND s.deleted_at IS NULL
    ) THEN RETURN false; END IF;
    IF EXISTS (SELECT 1 FROM public.sales s WHERE s.user_id = _user_id AND s.administrator) THEN
        RETURN true;
    END IF;
    SELECT o.effect INTO override_effect
    FROM public.user_permission_overrides o
    WHERE o.user_id = _user_id AND o.permission_key = _permission_key
      AND (o.tenant_id IS NULL OR o.tenant_id = _tenant_id)
      AND (o.expires_at IS NULL OR o.expires_at > now())
    ORDER BY (o.tenant_id IS NOT NULL) DESC, o.created_at DESC LIMIT 1;
    IF override_effect IS NOT NULL THEN RETURN override_effect = 'allow'; END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.tenant_memberships m
        JOIN public.access_role_permissions rp ON rp.role_id = m.access_role_id
        JOIN public.access_roles r ON r.id = m.access_role_id AND r.is_active
        WHERE m.user_id = _user_id AND m.status = 'active'
          AND ((_tenant_id IS NULL AND rp.data_scope = 'group') OR (_tenant_id IS NOT NULL AND (m.tenant_id = _tenant_id OR rp.data_scope = 'group')))
          AND rp.permission_key = _permission_key AND rp.allowed
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.crm_permission_scope(
    _user_id uuid, _permission_key text, _tenant_id bigint DEFAULT NULL
) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE override_row public.user_permission_overrides%rowtype; permission_scope text;
BEGIN
    IF auth.role() <> 'service_role' AND _user_id IS DISTINCT FROM auth.uid() THEN RETURN NULL; END IF;
    IF EXISTS (SELECT 1 FROM public.sales s WHERE s.user_id = _user_id AND s.administrator AND NOT coalesce(s.disabled, false)) THEN
        RETURN 'group';
    END IF;
    SELECT o.* INTO override_row FROM public.user_permission_overrides o
    WHERE o.user_id = _user_id AND o.permission_key = _permission_key AND o.effect = 'allow'
      AND (o.tenant_id IS NULL OR o.tenant_id = _tenant_id)
      AND (o.expires_at IS NULL OR o.expires_at > now())
    ORDER BY (o.tenant_id IS NOT NULL) DESC, o.created_at DESC LIMIT 1;
    IF FOUND THEN RETURN override_row.data_scope; END IF;
    SELECT rp.data_scope INTO permission_scope FROM public.tenant_memberships m
    JOIN public.access_role_permissions rp ON rp.role_id = m.access_role_id
    JOIN public.access_roles r ON r.id = m.access_role_id AND r.is_active
    WHERE m.user_id = _user_id AND m.status = 'active'
      AND ((_tenant_id IS NULL AND rp.data_scope = 'group') OR (_tenant_id IS NOT NULL AND (m.tenant_id = _tenant_id OR rp.data_scope = 'group')))
      AND rp.permission_key = _permission_key AND rp.allowed
    ORDER BY CASE rp.data_scope WHEN 'own' THEN 1 WHEN 'team' THEN 2 WHEN 'department' THEN 3 WHEN 'tenant' THEN 4 ELSE 5 END
    LIMIT 1;
    RETURN permission_scope;
END;
$$;

REVOKE ALL ON FUNCTION public.crm_has_permission(uuid, text, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_permission_scope(uuid, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_has_permission(uuid, text, bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_permission_scope(uuid, text, bigint) TO authenticated, service_role;

create or replace function public.crm_save_access_role(
  _actor_id uuid,
  _role_id bigint,
  _tenant_id bigint,
  _role_key text,
  _label text,
  _description text,
  _permissions jsonb
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_role_id bigint;
  grant_item jsonb;
  permission_key text;
  requested_scope text;
  actor_scope text;
  scope_rank jsonb := '{"own":1,"team":2,"department":3,"tenant":4,"group":5}'::jsonb;
  existing_role public.access_roles%rowtype;
begin
  if auth.role() <> 'service_role' or not public.crm_has_permission(_actor_id, 'roles.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _tenant_id is null then
    raise exception using errcode = '22023', message = 'Custom roles must belong to one operating company';
  end if;
  if jsonb_typeof(_permissions) <> 'array' then
    raise exception using errcode = '22023', message = 'Permissions must be an array';
  end if;

  if _role_id is null then
    insert into public.access_roles (role_key, label, description, tenant_id, is_system, created_by)
    values (_role_key, _label, coalesce(_description, ''), _tenant_id, false, _actor_id)
    returning id into saved_role_id;
  else
    select * into existing_role from public.access_roles where id = _role_id for update;
    if not found or existing_role.is_system or existing_role.tenant_id is distinct from _tenant_id then
      raise exception using errcode = '42501', message = 'System roles and roles from another company cannot be changed';
    end if;
    update public.access_roles set label = _label, description = coalesce(_description, ''), updated_at = now()
      where id = _role_id returning id into saved_role_id;
  end if;

  for grant_item in select value from jsonb_array_elements(_permissions)
  loop
    permission_key := grant_item->>'permission_key';
    requested_scope := grant_item->>'data_scope';
    if not exists (select 1 from public.access_permissions p where p.permission_key = grant_item->>'permission_key') then
      raise exception using errcode = '22023', message = 'Unknown permission';
    end if;
    if coalesce((grant_item->>'allowed')::boolean, false) then
      if requested_scope not in ('tenant','group') then
        raise exception using errcode = '22023', message = 'Own, team, and department scopes are unavailable until their row policies are configured';
      end if;
      if _tenant_id is not null and requested_scope = 'group' then
        raise exception using errcode = '22023', message = 'A company-scoped role cannot grant group-wide access';
      end if;
      if not public.crm_has_permission(_actor_id, permission_key, _tenant_id) then
        raise exception using errcode = '42501', message = 'Cannot grant a permission the actor does not hold';
      end if;
      actor_scope := public.crm_permission_scope(_actor_id, permission_key, _tenant_id);
      if coalesce((scope_rank->>requested_scope)::integer, 0) > coalesce((scope_rank->>actor_scope)::integer, 0) then
        raise exception using errcode = '42501', message = 'Cannot grant a broader data scope';
      end if;
    end if;
  end loop;

  delete from public.access_role_permissions where role_id = saved_role_id;
  insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope, updated_by)
  select saved_role_id, x->>'permission_key', coalesce((x->>'allowed')::boolean, false), x->>'data_scope', _actor_id
  from jsonb_array_elements(_permissions) x;
  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (_actor_id, _tenant_id, 'role.permissions.updated', jsonb_build_object('role_id', saved_role_id, 'role_key', _role_key));
  return saved_role_id;
end;
$$;

create or replace function public.crm_assign_user_access(
  _actor_id uuid,
  _target_user_id uuid,
  _access_role_id bigint,
  _tenant_ids bigint[],
  _default_tenant_id bigint
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_row public.access_roles%rowtype;
  prior_membership record;
  role_permission record;
  tenant_loop bigint;
  actor_scope text;
  scope_rank jsonb := '{"own":1,"team":2,"department":3,"tenant":4,"group":5}'::jsonb;
begin
  if auth.role() <> 'service_role' or _actor_id = _target_user_id then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _tenant_ids is null or cardinality(_tenant_ids) < 1 or cardinality(_tenant_ids) > 3 or not (_default_tenant_id = any(_tenant_ids)) then
    raise exception using errcode = '22023', message = 'Invalid operating-company assignment';
  end if;
  for prior_membership in
    select tenant_id from public.tenant_memberships where user_id = _target_user_id and status = 'active'
  loop
    if not public.crm_has_permission(_actor_id, 'users.manage', prior_membership.tenant_id) then
      raise exception using errcode = '42501', message = 'Permission denied for an existing company membership';
    end if;
  end loop;
  foreach tenant_loop in array _tenant_ids loop
    if not public.crm_has_permission(_actor_id, 'users.manage', tenant_loop) then
      raise exception using errcode = '42501', message = 'Permission denied for an assigned company';
    end if;
  end loop;
  if not exists (select 1 from public.sales where user_id = _target_user_id and not disabled and status = 'active' and deleted_at is null) then
    raise exception using errcode = '22023', message = 'Target user is not active';
  end if;
  select * into role_row from public.access_roles where id = _access_role_id and is_active;
  if not found or (role_row.tenant_id is not null and exists (select 1 from unnest(_tenant_ids) tid where tid <> role_row.tenant_id)) then
    raise exception using errcode = '22023', message = 'Role is unavailable for the selected companies';
  end if;
  if role_row.tenant_id is not null and exists (
    select 1 from public.access_role_permissions
    where role_id = role_row.id and allowed and data_scope = 'group'
  ) then
    raise exception using errcode = '22023', message = 'Company-scoped roles cannot grant group-wide access';
  end if;
  if exists (
    select 1 from public.tenant_memberships old_membership
    join public.access_roles old_role on old_role.id = old_membership.access_role_id
    where old_membership.user_id = _target_user_id and old_membership.status = 'active'
      and old_role.role_key = 'super_admin' and old_role.is_active
  ) and role_row.role_key <> 'super_admin' and not exists (
    select 1 from public.tenant_memberships other_membership
    join public.access_roles other_role on other_role.id = other_membership.access_role_id
    where other_membership.user_id <> _target_user_id and other_membership.status = 'active'
      and other_role.role_key = 'super_admin' and other_role.is_active
  ) and not exists (
    select 1 from public.sales other_admin
    where other_admin.user_id <> _target_user_id and other_admin.administrator
      and not coalesce(other_admin.disabled, false) and other_admin.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'Cannot remove the last active Super Admin';
  end if;
  if role_row.role_key = 'super_admin' and not exists (
    select 1 from public.tenant_memberships actor_membership
    join public.access_roles actor_role on actor_role.id = actor_membership.access_role_id
    where actor_membership.user_id = _actor_id and actor_membership.status = 'active'
      and actor_role.role_key = 'super_admin' and actor_role.is_active
  ) then
    raise exception using errcode = '42501', message = 'Only an active Super Admin may assign that role';
  end if;
  for role_permission in
    select permission_key, data_scope from public.access_role_permissions where role_id = role_row.id and allowed
  loop
    foreach tenant_loop in array _tenant_ids loop
      if not public.crm_has_permission(_actor_id, role_permission.permission_key, tenant_loop) then
        raise exception using errcode = '42501', message = 'Cannot assign permissions the actor does not hold';
      end if;
      actor_scope := public.crm_permission_scope(_actor_id, role_permission.permission_key, tenant_loop);
      if coalesce((scope_rank->>role_permission.data_scope)::integer, 0) > coalesce((scope_rank->>actor_scope)::integer, 0) then
        raise exception using errcode = '42501', message = 'Cannot assign a broader data scope';
      end if;
    end loop;
  end loop;

  update public.tenant_memberships set status = 'ended', is_default = false
    where user_id = _target_user_id and status = 'active' and not (tenant_id = any(_tenant_ids));
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select _target_user_id, tid, _access_role_id, 'active', tid = _default_tenant_id, now()
  from unnest(_tenant_ids) tid
  on conflict (user_id, tenant_id) do update set
    access_role_id = excluded.access_role_id,
    status = 'active',
    is_default = excluded.is_default,
    effective_from = now();

  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (_actor_id, _target_user_id, _default_tenant_id, 'user.access.updated',
    jsonb_build_object('role_id', _access_role_id, 'tenant_ids', to_jsonb(_tenant_ids), 'default_tenant_id', _default_tenant_id));
  return true;
end;
$$;

create or replace function public.crm_save_user_permission_override(
  _actor_id uuid,
  _user_id uuid,
  _tenant_id bigint,
  _permission_key text,
  _effect text,
  _data_scope text,
  _reason text,
  _expires_at timestamptz
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id bigint;
  actor_scope text;
  scope_rank jsonb := '{"own":1,"team":2,"department":3,"tenant":4,"group":5}'::jsonb;
begin
  if auth.role() <> 'service_role' or _actor_id = _user_id
    or not public.crm_has_permission(_actor_id, 'users.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _effect not in ('allow','deny') or _data_scope not in ('tenant','group')
    or length(trim(_reason)) < 5 then
    raise exception using errcode = '22023', message = 'Invalid override';
  end if;
  if _tenant_id is not null and _data_scope = 'group' then
    raise exception using errcode = '22023', message = 'A company-scoped override cannot grant group-wide access';
  end if;
  if not exists (select 1 from public.access_permissions where permission_key = _permission_key) then
    raise exception using errcode = '22023', message = 'Unknown permission';
  end if;
  if exists (select 1 from public.sales where user_id = _user_id and administrator)
    or exists (
      select 1 from public.tenant_memberships target_membership
      join public.access_roles target_role on target_role.id = target_membership.access_role_id
      where target_membership.user_id = _user_id and target_membership.status = 'active'
        and target_role.role_key = 'super_admin' and target_role.is_active
    ) then
    raise exception using errcode = '42501', message = 'Group administrator permissions cannot be overridden';
  end if;
  if _effect = 'allow' then
    if not public.crm_has_permission(_actor_id, _permission_key, _tenant_id) then
      raise exception using errcode = '42501', message = 'Cannot grant a permission the actor does not hold';
    end if;
    actor_scope := public.crm_permission_scope(_actor_id, _permission_key, _tenant_id);
    if coalesce((scope_rank->>_data_scope)::integer, 0) > coalesce((scope_rank->>actor_scope)::integer, 0) then
      raise exception using errcode = '42501', message = 'Cannot grant a broader data scope';
    end if;
  end if;
  if _tenant_id is not null then
    insert into public.user_permission_overrides
      (user_id, tenant_id, permission_key, effect, data_scope, reason, expires_at, granted_by)
    values (_user_id, _tenant_id, _permission_key, _effect, _data_scope, trim(_reason), _expires_at, _actor_id)
    on conflict (user_id, tenant_id, permission_key) where tenant_id is not null
    do update set effect = excluded.effect, data_scope = excluded.data_scope,
      reason = excluded.reason, expires_at = excluded.expires_at, granted_by = excluded.granted_by
    returning id into saved_id;
  else
    insert into public.user_permission_overrides
      (user_id, tenant_id, permission_key, effect, data_scope, reason, expires_at, granted_by)
    values (_user_id, null, _permission_key, _effect, _data_scope, trim(_reason), _expires_at, _actor_id)
    on conflict (user_id, permission_key) where tenant_id is null
    do update set effect = excluded.effect, data_scope = excluded.data_scope,
      reason = excluded.reason, expires_at = excluded.expires_at, granted_by = excluded.granted_by
    returning id into saved_id;
  end if;
  insert into public.user_access_audit_events(actor_user_id,target_user_id,tenant_id,action,details)
  values (_actor_id,_user_id,_tenant_id,'user.override.' || _effect,
    jsonb_build_object('permission_key',_permission_key,'data_scope',_data_scope,'reason',trim(_reason),'expires_at',_expires_at));
  return saved_id;
end;
$$;

create or replace function public.crm_set_user_access_status(
  _actor_id uuid,
  _user_id uuid,
  _status text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  membership_row record;
  audit_tenant_id bigint;
begin
  if auth.role() <> 'service_role' or _actor_id = _user_id
    or _status not in ('active','suspended','deactivated') then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  for membership_row in
    select tenant_id from public.tenant_memberships where user_id = _user_id and status = 'active'
  loop
    if not public.crm_has_permission(_actor_id, 'users.manage', membership_row.tenant_id) then
      raise exception using errcode = '42501', message = 'Permission denied for this company';
    end if;
  end loop;
  if not exists (select 1 from public.tenant_memberships where user_id = _user_id and status = 'active')
    and not public.crm_has_permission(_actor_id, 'users.manage', null) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  select tenant_id into audit_tenant_id from public.tenant_memberships
    where user_id = _user_id and status = 'active'
    order by is_default desc, tenant_id limit 1;
  if not exists (select 1 from public.sales where user_id = _user_id) then
    raise exception using errcode = 'P0002', message = 'User not found';
  end if;
  if _status <> 'active' and exists (
    select 1 from public.sales target where target.user_id = _user_id and (
      target.administrator or exists (
        select 1 from public.tenant_memberships target_membership
        join public.access_roles target_role on target_role.id = target_membership.access_role_id
        where target_membership.user_id = _user_id and target_membership.status = 'active'
          and target_role.role_key = 'super_admin' and target_role.is_active
      )
    )
  ) and not exists (
    select 1 from public.sales other_user where other_user.user_id <> _user_id
      and not coalesce(other_user.disabled, false) and other_user.status = 'active'
      and (other_user.administrator or exists (
        select 1 from public.tenant_memberships other_membership
        join public.access_roles other_role on other_role.id = other_membership.access_role_id
        where other_membership.user_id = other_user.user_id and other_membership.status = 'active'
          and other_role.role_key = 'super_admin' and other_role.is_active
      ))
  ) then
    raise exception using errcode = '42501', message = 'Cannot suspend the last active group administrator';
  end if;
  if _status <> 'active' and exists (
    select 1 from public.sales target where target.user_id = _user_id and target.administrator
    union all
    select 1 from public.tenant_memberships target_membership
      join public.access_roles target_role on target_role.id = target_membership.access_role_id
      where target_membership.user_id = _user_id and target_membership.status = 'active'
        and target_role.role_key = 'super_admin' and target_role.is_active
  ) and public.crm_permission_scope(_actor_id, 'users.manage', null) is distinct from 'group' then
    raise exception using errcode = '42501', message = 'Only a Group Super Admin may suspend a Group Super Admin';
  end if;
  update public.sales
    set status = _status, disabled = (_status <> 'active'), updated_at = now()
    where user_id = _user_id;
  insert into public.user_access_audit_events(actor_user_id,target_user_id,tenant_id,action,details)
  values (_actor_id,_user_id,audit_tenant_id,'user.status.updated',jsonb_build_object('status',_status));
  return true;
end;
$$;

revoke all on function public.crm_save_access_role(uuid, bigint, bigint, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.crm_assign_user_access(uuid, uuid, bigint, bigint[], bigint) from public, anon, authenticated;
revoke all on function public.crm_save_user_permission_override(uuid, uuid, bigint, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.crm_set_user_access_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.crm_save_access_role(uuid, bigint, bigint, text, text, text, jsonb) to service_role;
grant execute on function public.crm_assign_user_access(uuid, uuid, bigint, bigint[], bigint) to service_role;
grant execute on function public.crm_save_user_permission_override(uuid, uuid, bigint, text, text, text, text, timestamptz) to service_role;
grant execute on function public.crm_set_user_access_status(uuid, uuid, text) to service_role;
