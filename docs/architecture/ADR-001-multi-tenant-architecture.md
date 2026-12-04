# ADR-001: Multi-Tenant Architecture

## Status: Proposed
## Date: 2026-11-29
## Author: Principal Software Architect

## Context

GroupCRM needs to support multiple legal businesses (organizations) under a group holding structure, with proper data isolation (tenancy) at the database level via PostgreSQL Row Level Security (RLS). The current implementation has inconsistent use of `tenant_id`, `organization_id`, and `sales_id` across tables, and duplicate membership models (`tenant_memberships` vs `user_company_memberships`).

## Decision Drivers

- **Group holding entity:** UAE-based group with multiple legal operating companies
- **Legal companies/organizations:** Each has its own brand, currency, timezone, admin team
- **Tenant/security boundary:** PostgreSQL RLS boundary — users can only access data within their authorized tenant(s)
- **User membership:** Users belong to one or more organizations with specific roles/departments
- **Department-level access:** Fine-grained access within an organization
- **Effective dates:** Memberships have start/end dates; provisional/active/suspended/ended statuses
- **Cross-company management:** Only when explicitly authorized via group-level permissions

## Considered Options

### Option A: Single Tenant, Multiple Companies
- One `tenant_id`, multiple `organization_id` values per user
- All data in single tenant, filtered by `organization_id`
- **Pros:** Simpler model, less RLS complexity
- **Cons:** Doesn't support true multi-tenant isolation; all users share same security boundary; harder to enforce per-company data ownership; future separation would be disruptive

### Option B: True Multi-Tenant (CHOOSEN)
- Each organization has its own `tenant_id`
- Users have memberships in one or more tenants
- RLS policies filter by `tenant_id`
- Duplicate membership data per tenant for access control
- **Pros:** Strongest isolation; supports independent branding, currency, timezone per tenant; clear separation for compliance; easier to spin off companies; granular access control
- **Cons:** More complex RLS policies; more membership records to manage; cross-tenant reporting requires explicit permissions; some data duplication

### Option C: Hybrid (Tenant + Organization)
- `tenant_id` for group-level security boundary
- `organization_id` for company-level data partitioning within a tenant
- Mixed usage across tables
- **Pros:** Some isolation; gradual migration path
- **Cons:** Confusing semantics; inconsistent application across tables; hard to maintain; eventual migration to Option B required anyway

## Decision: Option B — True Multi-Tenant Architecture

### Rationale

1. **Clear ownership:** Each legal company owns its data completely; no cross-company data leakage possible at DB level
2. **Compliance:** Supports GDPR and data residency requirements per legal entity
3. **Brand independence:** Each organization can have its own branding, currency, timezone
4. **Future separation:** If a company ever needs to spin off independently, it's a simple tenant-level operation
5. **Granular access:** Users can be in multiple tenants with different roles per tenant
6. **Scalable:** Model supports 10+ organizations without performance degradation

### Architecture Summary

```
Group Holding (Top-Level)
    │
    ├── Tenant: Goldland Contracting LLC
    │   ├── tenant_id: goldland-uuid
    │   ├── domain: goldland.ae
    │   ├── currency: AED
    │   ├── timezone: Asia/Dubai
    │   ├── branding: { primary, accent, logo }
    │   └── active users with roles
    │
    ├── Tenant: Abbadi Tech Technical Services LLC
    │   ├── tenant_id: abbadi-uuid
    │   ├── domain: abbaditech.ae
    │   ├── currency: AED
    │   ├── timezone: Asia/Dubai
    │   └── active users with roles
    │
    ├── Tenant: Casavera Interiors LLC
    │   ├── tenant_id: casavera-uuid
    │   ├── domain: casavera.ae
    │   ├── currency: AED
    │   ├── timezone: Asia/Dubai
    │   └── active users with roles
    │
    └── Group-level admins (can access all tenants with explicit permission)
```

### Canonical Ownership and Membership Model

#### 1. Tenant (Security Boundary)
- **Table:** `public.tenants` (or mapped to `public.organizations` with `tenant_id`)
- **Identified by:** `tenant_id` (UUID or numeric)
- **Properties:** `name`, `legal_name`, `domain`, `currency`, `timezone`, `branding`, `active`
- **Purpose:** PostgreSQL RLS boundary; all business data has `tenant_id` column; policies filter by this

#### 2. Organization (Legal Company)
- **Table:** `public.organizations`
- **Linked to:** `public.tenants` via `tenant_id`
- **Properties:** `name`, `legal_name`, `tenant_id`, `department_structure`
- **Purpose:** Represents a legal operating company within the group; each has its own admin team, branding customization

#### 3. User (Authenticated Identity)
- **Table:** `public.sales` (linked to Supabase `auth.users` via `user_id`)
- **Properties:** `user_id` (Supabase auth UUID), `first_name`, `last_name`, `avatar`, `administrator` boolean, `role_name`, `department`
- **Purpose:** Front-line user account; identity is from Supabase authentication

#### 4. Membership (User ↔ Tenant Relationship)
- **Table:** `public.tenant_memberships` (authoritative model)
- **Replaces:** `public.user_company_memberships` (consolidate)
- **Composite PK:** `(user_id, tenant_id)` or surrogate `id`
- **Properties:**
  - `user_id` → references `public.sales.id` (the authenticated user)
  - `tenant_id` → the tenant the user belongs to
  - `role_id` → reference to `public.roles.id` (role within this tenant)
  - `department` → department within the organization
  - `job_title` → user's job title
  - `status` → `provisional` | `active` | `suspended` | `ended`
  - `is_temporary` → boolean for time-limited access
  - `reviewed_by` → who approved the membership (admin user ID)
  - `reviewed_at` → when it was approved
  - `effective_from` → start date of membership
  - `effective_to` → end date of membership (if applicable)
  - `created_at` → when membership record was created

#### 5. Role (Permission Set)
- **Table:** `public.roles`
- **Properties:** `name` (e.g., "Organization Admin", "Sales Manager", "Employee"), `description`, `is_system_role`
- **Purpose:** Configurable permission set; NOT hard-coded in React components
- **Role Permissions:** `public.role_permissions` links roles to specific resource permissions

#### 6. Permission (Specific Access Right)
- **Table:** `public.role_permissions`
- **Properties:**
  - `role_id` → references `public.roles.id`
  - `resource` → e.g., "contacts", "deals", "tasks", "organizations"
  - `action` → "read", "create", "update", "delete"
  - `scope` → "own" | "team" | "department" | "organization" | "group"
  - `condition` → optional JSON for conditional access (e.g., "only own department's records")

#### 7. Department (Organizational Unit)
- **Table:** `public.departments`
- **Properties:** `name`, `tenant_id`, `parent_department_id` (for sub-departments), `code`, `description`
- **Purpose:** Organizational hierarchy within a tenant; used for department-scoped access

### Hierarchy Enforcement Flow

```
User logs in
  ↓
Supabase JWT verified → user_id extracted
  ↓
Query public.tenant_memberships 
   WHERE user_id = <authenticated_user_id>
   AND status = 'active'
   AND effective_from <= NOW()
   AND (effective_to IS NULL OR effective_to > NOW())
  ↓
Result: list of tenant_ids user belongs to (active, valid memberships)
  ↓
UI shows: organization selector with user's accessible organizations
  ↓
User selects organization
  ↓
Frontend sets current_tenant_id in UI state (optional preference in localStorage)
  ↓
All subsequent API requests include: X-Tenant-Id header or tenant_id filter
  ↓
PostgreSQL RLS automatically applies (no additional WHERE clause needed)
  ↓
User can only read/modify/delete records where tenant_id = their authorized tenant
  ↓
Attempt to access another tenant's records → RLS policy denies (SELECT check fails)
  ↓
User switches organization → re-validate membership server-side → update UI preference
```

### RLS Policy Template

```sql
-- Generic pattern for all business tables
CREATE POLICY "<resource>_read" ON public.<resource> 
FOR SELECT TO authenticated USING (
    EXISTS (
        SELECT 1 FROM public.tenant_memberships ucm
        WHERE ucm.user_id = auth.uid()
        AND ucm.tenant_id = <resource>.tenant_id
        AND ucm.status = 'active'
    )
    OR public.is_admin_scope('organization')
);

CREATE POLICY "<resource>_insert" ON public.<resource> 
FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.tenant_memberships ucm
        WHERE ucm.user_id = auth.uid()
        AND ucm.tenant_id = EXCLUDED.tenant_id  -- new record must match user's tenant
        AND ucm.status = 'active'
    )
);

CREATE POLICY "<resource>_update" ON public.<resource> 
FOR UPDATE TO authenticated USING (
    EXISTS (
        SELECT 1 FROM public.tenant_memberships ucm
        WHERE ucm.user_id = auth.uid()
        AND ucm.tenant_id = <resource>.tenant_id
        AND ucm.status = 'active'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.tenant_memberships ucm
        WHERE ucm.user_id = auth.uid()
        AND ucm.tenant_id = <resource>.tenant_id
        AND ucm.status = 'active'
    )
);

CREATE POLICY "<resource>_delete" ON public.<resource> 
FOR DELETE TO authenticated USING (
    EXISTS (
        SELECT 1 FROM public.tenant_memberships ucm
        WHERE ucm.user_id = auth.uid()
        AND ucm.tenant_id = <resource>.tenant_id
        AND ucm.status = 'active'
    )
);
```

**Note:** `public.is_admin_scope('organization')` is a proposed replacement for the current `public.is_admin()` that checks if the user has admin role FOR THIS SPECIFIC TENANT/ORGANIZATION, not a blanket global admin.

### Migration Plan: Consolidating `user_company_memberships` → `tenant_memberships`

#### Phase 1: Audit
```sql
-- Identify all records in user_company_memberships
SELECT * FROM public.user_company_memberships;

-- Identify all records in tenant_memberships
SELECT * FROM public.tenant_memberships;

-- Check for duplicates (same user_id + tenant_id in both tables)
SELECT user_id, tenant_id, COUNT(*) as cnt
FROM (
    SELECT user_id, tenant_id FROM public.user_company_memberships
    UNION ALL
    SELECT user_id, tenant_id FROM public.tenant_memberships
) t
GROUP BY user_id, tenant_id
HAVING cnt > 1;
```

#### Phase 2: Backfill
```sql
-- Migrate user_company_memberships data into tenant_memberships
INSERT INTO public.tenant_memberships (
    id, sales_id, tenant_id, role_id, department, job_title,
    status, is_temporary, reviewed_by, reviewed_at,
    effective_from, effective_to, created_at
)
SELECT 
    uuid_generate_v4(),
    sales_id,  -- map user_company_memberships.sales_id to sales.id
    tenant_id,  -- map to tenant_id (may need mapping table)
    role_id,    -- may need to map role names to roles table IDs
    department,
    job_title,
    status,
    is_temporary,
    reviewed_by,
    reviewed_at,
    effective_from,
    effective_to,
    created_at
FROM public.user_company_memberships
ON CONFLICT (user_id, tenant_id) DO NOTHING;  -- or UPDATE if record exists
```

#### Phase 3: Validation
```sql
-- Verify all users from user_company_memberships now have records in tenant_memberships
SELECT COUNT(*) as old_count FROM public.user_company_memberships;
SELECT COUNT(*) as new_count FROM public.tenant_memberships
WHERE tenant_id IN (SELECT DISTINCT tenant_id FROM public.user_company_memberships);

-- Check membership statuses are preserved
SELECT status, COUNT(*) 
FROM public.tenant_memberships 
WHERE tenant_id IN (SELECT DISTINCT tenant_id FROM public.user_company_memberships)
GROUP BY status;
```

#### Phase 4: Deprecation
```sql
-- After validation and data integrity confirmed:
-- 1. Revoke all grants on user_company_memberships
REVOKE ALL ON public.user_company_memberships FROM authenticated, anon, service_role;

-- 2. Optionally, add a NOTICE trigger or view to redirect queries
CREATE OR REPLACE VIEW public.user_company_memberships_view AS
SELECT * FROM public.tenant_memberships
WHERE status != 'ended';  -- or some other filter

-- 3. After a release cycle where no code references user_company_memberships directly:
-- Drop the table (if absolutely certain no dependencies)
-- DROP TABLE public.user_company_memberships;
```

### Permission Structure (Suggested Roles)

| Role Name | Scope | Typical Permissions |
|-----------|-------|---------------------|
| Group Super Admin | group | Access all tenants/orgs; manage users across group; view consolidated reports |
| Organization Admin | organization | Full CRUD on all resources within their organization; manage users, roles, departments within org |
| Director | organization | CRUD on deals, projects, quotes; can approve budget overrides |
| Department Manager | department | CRUD on tasks, site visits, deliverables within their department; view reports for dept |
| Project Manager | project | Create/manage projects, milestones, deliverables; approve project milestones |
| Sales Manager | organization | CRUD on leads, deals, contacts within org; manage sales pipeline |
| Sales Executive | organization | Create/manage own deals, contacts, tasks; view team deals |
| Finance Manager | organization | View invoices, payments, financial reports; manage budget tracking |
| HR Manager | organization | View employee records, attendance, performance; manage onboarding |
| Employee | organization | Create/update own contacts, tasks, notes; view own deals and projects; limited admin |
| External Customer | limited | View own deals/quotes; submit contact form; limited self-service |

**Permissions are configurable** via `public.role_permissions` table, not hard-coded in React components.

### Scopes

- **Own:** User can only access their own records (e.g., "my contacts only")
- **Team:** User can access records owned by their team/department
- **Department:** User can access records within their department
- **Organization:** User can access all records within their organization (default for org admins)
- **Group:** User can access records across multiple tenants (group super admins only)

### Effective Date Enforcement

RLS policies include effective date validation:
```sql
AND EXISTS (
    SELECT 1 FROM public.tenant_memberships ucm
    WHERE ucm.user_id = auth.uid()
    AND ucm.tenant_id = <resource>.tenant_id
    AND ucm.status = 'active'
    AND ucm.effective_from <= CURRENT_TIMESTAMP
    AND (ucm.effective_to IS NULL OR ucm.effective_to > CURRENT_TIMESTAMP)
)
```

### Cross-Tenant Access Governed by Explicit Permissions

- Group super admins can access other tenants only if they have `role_permissions` with `scope = 'group'` and appropriate `resource`/`action`
- No implicit cross-tenant access — every query must pass RLS checks
- Organization admins cannot access other organizations' data even within the same group
- Users can only switch organizations via UI with validated membership

### Diagram: Tenant Hierarchy

```
┌─────────────────────────────────────────────────────────────────┐
│                    GROUP HOLDING ENTITY                         │
│  (Overall license, overall compliance, group-level administration)│
│                                                                 │
├─────────────────────┬─────────────────────┬─────────────────────┤
│     TENANT 1        │     TENANT 2        │     TENANT 3        │
│  (Goldland CLLC)   │  (Abbadi TTS LLC)   │  (Casavera Interiors)│
│                   │                     │                     │
│  tenant_id: gold  │  tenant_id: abbadi  │  tenant_id: casava  │
│                   │                     │                     │
│  ┌────────────────┐┌────────────────┐┌────────────────┐│
│  │ organizations  ││ organizations   ││ organizations   ││
│  │ (legal companies)││ (legal companies)││ (legal companies)││
│  └────────────────┘└────────────────┘└────────────────┘│
│                   │                     │                     │
│  ┌────────────────┐┌────────────────┐┌────────────────┐│
│  │ users          ││ users          ││ users          ││
│  │ (sales)        ││ users          ││ users          ││
│  │ with roles      ││ with roles      ││ with roles      ││
│  └────────────────┘└────────────────┘└────────────────┘│
│                   │                     │                     │
│  ┌────────────────┐┌────────────────┐┌────────────────┐│
│  │ memberships    ││ memberships    ││ memberships    ││
│  │ (tenant_mems)  ││ (tenant_mems)  ││ (tenant_mems)  ││
│  │ role_id, dept   ││ role_id, dept   ││ role_id, dept   ││
│  └────────────────┘└────────────────┘└────────────────┘│
└─────────────────────────────────────────────────────────────────┘

Group-level admins have `scope = 'group'` in role_permissions and can
cross tenant boundaries with explicit authorization. All other roles
are confined to their assigned tenant.
```