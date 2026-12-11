# User and Access Management: Phase 0 Audit

Date: 2026-12-11
Repository branch inspected: `fix/messenger-persistence`
Scope: current authentication, user records, memberships, role/permission data, frontend access decisions, RLS, and user administration.

## Executive summary

The CRM already has the beginnings of account and role management: Supabase Auth accounts, a `sales` profile row, tenant memberships, role tables, RLS policies, and a server-side `users` Edge Function. The current Sales screen can invite a user with one static role and one operating company.

It does not yet provide a complete User & Access Management module. There is no role editor, permission catalog UI, per-user override, scope editor, team/reporting administration, user activity view, or session/device management. The database and frontend also describe permissions in different ways. Creating a larger UI before reconciling those contracts would make it possible to display access settings that the database does not enforce.

The recently pushed branch includes two interim fixes: the auth provider now reads memberships separately from `sales`, and its unconditional frontend allow has been removed. Those changes are not a substitute for database authorization and have not yet been verified against the live QA schema. Production and QA must be treated as unverified until their migration state and RLS behavior are checked.

## Current identity and access flow

```text
Supabase Auth user
    └─ public.sales profile (created by auth trigger)
        └─ public.tenant_memberships (user, operating company, role, status)
            └─ public.roles
                └─ public.role_permissions

React auth provider → role/resource map → CanAccess and resource menus
Supabase/Postgres RLS → table policies and SQL helper functions
Users Edge Function → privileged invite and account updates
```

### Accounts and profiles

- `auth.users` is the login identity. `public.sales` is the CRM employee record; `handle_new_user()` creates it from auth metadata.
- `public.user_invitations` currently contains only a `user_id` allow-list row. The auth trigger consumes and deletes that row. It has no invitation status, role snapshot, expiry, or token hash.
- The `sales` record has `first_name`, `last_name`, `email`, `administrator`, `user_id`, `avatar`, `disabled`, and `secondary_emails`. A distinct invited/active/suspended/deactivated lifecycle and several employee details in the brief are not represented here.
- The Sales page supports basic user creation and displays name, email, administrator, and disabled state. The invite form uses a hard-coded role choice list and one tenant ID. It is not a user profile or access editor.
- The `users` Edge Function is the correct server-side seam for privileged Auth actions and keeps the service-role client server-side. Its current handlers cover invitation (`POST`) and selected profile flags (`PATCH`), not the full lifecycle requested.

### Companies and memberships

- The domain glossary calls operating companies **tenants**. `public.tenants` represents Goldland, Abbadi Tech, and Casavera; `public.organizations` represents customers.
- The migrations also contain `public.user_company_memberships`, which links users to customer organizations and roles. `public.tenant_memberships` links users to operating tenants. They have different meanings and must not be merged by name alone.
- The current invite function assigns a `tenant_memberships` row. The UI form exposes one tenant, while the brief calls for multiple operating-company access and a default company.

### Roles and permissions

- `role_permissions` exists in migrations with `role_id`, `permission`, `resource`, and `allowed` fields.
- The authoritative migration comments say the shipped `roles` shape is `id`, `name`, `description`, and `organization_id`. The declarative schema instead describes `key`, `label`, `scope_default`, and `requires_mfa`, with no `organization_id`. These are incompatible contracts.
- The declarative `private_can(tenant_id, entity, action)` function expects `permissions.entity/action`, `role_permissions.permission_id/scope`, and `roles.scope`. The migrations document a different `role_permissions` shape and state that `permissions` has no creating migration. This function cannot be treated as a verified, deployed authorization source.
- The current frontend map is resource-level. Its `action` argument is not used to distinguish `view`, `create`, `edit`, `delete`, or `export`. It cannot express data scopes or per-user exceptions.
- The branch now denies frontend access when no active CRM profile is loaded and applies the resource map. The underlying table policies remain the security control; this frontend map only governs presentation and routing.

### RLS and server enforcement

- Migrations define `crm_is_admin()`, based on `sales.administrator`, `crm_is_tenant_member(tenant_id)`, based on active tenant membership, and `crm_org_in_my_tenants(organization_id)` for role/reference-table reads.
- The RLS migration for role tables grants writes to the administrator helper and limits reads by organization. It does not implement the requested permission/action/scope model.
- Tenant-isolation policies often authorize any active member of the row's tenant (or an administrator). That enforces a tenant boundary but does not enforce distinctions such as own vs team vs company, or module actions.
- A full policy audit by table and operation is still required. Existing policies must be compared with the live QA schema before replacement.

### Routes and user experience

- Desktop CRM custom routes use `CanAccess` for several modules and show `AccessDeniedPage` when the check denies access. Other custom/mobile routes do not consistently use the same guard.
- `AccessDeniedPage` gives a useful next step, but it cannot distinguish a true denial from an authorization lookup/schema failure. Auth/profile loading failures can therefore look like a permission problem or leave a route unavailable.
- Resource menus use the auth provider's `canAccess`; they do not expose role configuration. There is no permission preview, impact count, audit viewer, or per-user access detail screen.

## Verified gaps and risks

| Priority | Finding | User impact / security impact |
|---|---|---|
| Blocker | Deployed schema, migration definitions, and declarative schema disagree for roles and permissions. | Queries or policy functions can fail at runtime; role settings shown by the UI may not correspond to deployed data. |
| High | Frontend permissions are resource-only and do not evaluate the requested action or row scope. | A user can be shown create/edit controls based on a list-level resource decision. RLS must independently prevent unauthorized writes. |
| High | RLS primarily models active tenant membership and administrator status, not the requested role/action/scope matrix. | Company isolation may work while users within one company still have overly broad access. This needs live policy tests. |
| High | The current user form supports one static role and one tenant; there is no role or permission management screen. | Admins cannot tailor access to a person's responsibilities from the CRM. |
| High | `administrator` and `disabled` coexist with role memberships, and Edge Function authorization uses the administrator boolean. | There are multiple definitions of admin authority and unclear behavior when membership and profile flags disagree. |
| High | The invite allow-list is a single `user_id` row consumed by an auth trigger, not a full invitation lifecycle record. | Pending, expired, resent, accepted, and revoked invitation states cannot be reliably administered or audited. |
| Medium | Operating tenant membership and customer organization membership are both called company membership in parts of the schema/UI. | Risk of granting the wrong kind of access during a multi-company access UI change. |
| Medium | Team/reporting data, permission overrides, and user-facing audit history are not established as a complete module. | Own/team/department scopes and temporary per-user access cannot be safely configured. |
| Medium | Desktop and mobile route access is not fully consistent; the permission screen itself does not yet exist. | A user may reach a route through a path that is hidden in another layout. RLS remains essential. |
| Medium | The last-super-admin rule, self-demotion protection, and permission-grant ceilings are not implemented as a complete workflow. | A mistaken or malicious access edit could remove all administrators or grant privileges the actor does not hold. |

## Proposed data model (reuse first; do not create duplicate identity tables)

This is the proposed target, not an applied schema. Keep `auth.users` as the credential store and keep `sales` as the existing CRM profile anchor unless the schema audit proves it cannot safely serve that role.

1. **Profile and lifecycle:** extend `sales` additively for employee code, phone, designation, department, manager, and lifecycle status, while retaining `disabled` during a compatibility period. Keep email and credentials owned by Supabase Auth. Define a safe backfill from `disabled` and existing invitation records before changing reads.
2. **Operating-company access:** make `tenant_memberships` the canonical link from a user to one or more operating tenants. Add an explicit default-tenant marker and constraints so each user has at most one default. Preserve `user_company_memberships` for customer-organization access; do not reinterpret it as operating-company membership.
3. **Role catalog:** reconcile `roles` into one schema with stable key, display label, system/custom marker, tenant/group scope, and MFA requirement. Preserve existing role IDs and names in a reversible migration. Seed current roles only after mapping every existing membership and reviewing duplicate/tenant-specific role names.
4. **Permission catalog and grants:** add a normalized permission catalog keyed by `module.action` (for example `projects.view`, `projects.edit`, `users.manage`). Migrate existing `role_permissions` values into it, then retain a compatibility view or adapter while old readers are removed. Role grants include an explicit data scope: own, team, department, tenant, or group.
5. **Individual exceptions:** add a user permission override keyed by user, permission, tenant/scope, with `grant` or `deny`, optional expiry, reason, and grantor. Deny wins over a role grant. A caller may not grant a permission or scope they do not hold.
6. **Teams:** add teams and user/team membership only when the scope policy is approved. Add manager/reporting links for team scopes, with indexes and cycle prevention. Do not infer teams from department text.
7. **Invitations and audit:** evolve the current invitation record into a lifecycle ledger with an invitation ID, normalized email, target roles and tenant memberships, inviter, status, expiry, and accepted user. Store only a hash if an application-managed token is required; prefer Supabase Auth's invite/reset token flow. Reuse the verified audit table after resolving `audit_log` vs `audit_logs` drift; record actor, action, subject, before/after, timestamp, and request metadata.
8. **Sessions/devices:** use Supabase Auth for session revocation and avoid storing access tokens. Add a device/session inventory only if a supported server-side signal and retention policy are defined; IP and user-agent data need an explicit privacy/retention decision.

## Authorization interface proposal

Create one access module whose small interface hides the table and policy details:

- Admin UI calls `listUsers`, `inviteUser`, `updateUser`, `setUserAccess`, `listRoles`, `saveRole`, and `listAuditEvents` through a typed data-provider adapter / Edge Function.
- Postgres exposes `has_permission(user_id, permission_key, tenant_id, record_context)` and `permission_scope(user_id, permission_key, tenant_id)` as the enforcement seam. Both fail closed and read the same role grants and user overrides.
- RLS uses those functions for reads and writes; privileged Auth operations remain in Edge Functions that independently validate the caller and reject privilege escalation.
- Frontend `usePermission` and route/menu/field guards consume the same effective permission snapshot for usability. They never replace RLS or Edge Function checks.
- Permission precedence: explicit user deny, explicit user grant, role grant, then deny. Scope can only narrow the maximum scope granted by the role. A user cannot change their own role or elevate another user beyond their own grantable permissions. Keep at least one active Super Admin.

## Safe implementation sequence after review

1. Reconcile live QA migration state and the role/permission/auth schema contracts; capture a redacted schema report. Resolve the `roles`, `permissions`, `tenant_memberships`, and audit table differences before any migration that rewrites policies.
2. Define and approve the compatibility matrix for every current user and role. The migration must preserve the reviewed effective access, not silently broaden it.
3. Add the catalog, normalized role grants, overrides, and helper functions additively. Backfill and compare old/new decisions for all existing memberships before switching RLS.
4. Apply to QA, run positive and negative RLS tests for each role, tenant, module, and action, then promote only after a security review.
5. Build the Users & Access screens on the verified authorization seam: list/search, invite, profile/access, roles matrix, overrides, company membership, and audit. Add teams/session features only with the privacy and policy decisions above.

## Decisions requested before implementation

1. Approve the model above as the basis for an additive module that reuses `sales`, `tenant_memberships`, and Supabase Auth rather than creating a second profile/credential system.
2. Confirm whether custom roles are shared across all operating companies or scoped to a single operating company. Recommended default: system roles shared; custom roles scoped to one tenant unless explicitly created for Group scope.
3. Confirm the initial role matrix and data scopes. The proposed roles are Super Admin, Company Admin, Company Manager, Project Manager, Sales, Site Engineer/Employee, Accounts, and Viewer; exact action grants require business approval because current deployed behavior is inconsistent.
4. Confirm whether User & Access Management should ship first with user search/invite/suspend, multi-company assignment, role matrix, per-user overrides, and audit history, while teams, session/device inventory, field-level rules, CSV bulk actions, and impersonation follow in later slices. Recommended: yes; keep impersonation out of the first release.

## Implementation status

The approved V1 work is being built on `feature/user-access-management`:

- A responsive Users & Access screen provides user search, invitations, company memberships, role editing, scoped permission exceptions, account suspension/reactivation, and an audit feed.
- `user-access` is a Supabase Edge Function with Zod validation and server-side authorization. Role, membership, override, and status writes use transactional database functions.
- An additive migration creates the permission catalog and role model, maps existing memberships, adds profile lifecycle fields, and seeds conservative action-level defaults. System administrator access is protected against self edits and last-admin removal.
- Restrictive RLS policies apply module actions to the main tenant-scoped CRM tables, preserving their existing tenant boundary checks while requiring the role permission on direct API access.
- The auth provider reads the new role model and uses a legacy profile/membership query fallback during staged rollout.

This branch is not yet verified against QA. Local Supabase validation could not start because the Docker engine is unavailable, and the linked QA project denied the CLI migration-list request with HTTP 403. No remote migration or Edge Function deployment has been run.

Before treating role-based access as production-ready, the QA rollout must apply the migration and deploy `user-access`, then run positive and negative checks for each role and tenant. The initial restrictive policy set covers the main tenant-scoped contacts, deals, leads, projects, tasks, messages, meetings, quotes, invoice, feed, and company tables. Tables without a `tenant_id` column or enabled RLS are skipped, and the remaining schema needs the same action-policy review before release. V1 only permits tenant and group data scopes. Own, team, and department scopes need stable ownership and team models before the UI can safely offer them.

The browser console's `/manifest.json` redirect to Vercel SSO is separate from the CRM access code; it points to Vercel domain protection or routing configuration. QA must serve the manifest directly without redirecting it to an HTML sign-in page. The `users` OPTIONS 404 similarly indicates the deployed Edge Function endpoint is missing or not deployed; the QA deploy must include the existing `users` function and this branch's `user-access` function.
