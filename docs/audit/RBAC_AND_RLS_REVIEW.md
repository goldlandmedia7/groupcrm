# Group CRM — Multi-Tenant RBAC & PostgreSQL RLS Review

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Benchmark:** OWASP ASVS v4.0.3 Chapter 4 (Access Control)  

---

## 1. Multi-Tenant Authorization Model

Group CRM enforces a 3-dimensional permission model:
$$\text{Permission} = \text{Entity} \times \text{Action} \times \text{Scope}$$

### Scopes Supported:
1. `own`: Operates strictly on records created by or assigned to the authenticated user.
2. `assigned`: Operates on records where the user is an assigned member (e.g., project team members).
3. `tenant`: Operates across all records within the user's active tenant (e.g., Goldland Contracting, Abbadi Tech, or Casavera Interiors).
4. `group`: Operates across all three operating entities (restricted to executive management: Navas, Abrar, Zaki).

---

## 2. Roles & Permissions Matrix

| Role Family | Primary Personas | Permitted Entities | Scope | RLS Policy Evaluation |
|---|---|---|---|---|
| **Group Executive / Full Access** | Navas (MD), Abrar (GM), Zaki (IT) | All modules (Projects, Leads, Quotes, Invoices, Portals, Settings) | `group` | Evaluates `r.scope = 'group'` across all tenant records. Audited reads for sensitive financial data. |
| **Site & MEP Engineer** | Sadiq, Arshad, Samson | Projects, Tasks, Daily Logs, Site Visits | `assigned` | `public.is_project_member(project_id)` or assigned task owner. |
| **Architectural / Fit-Out Designer** | Asma, Rasiba, Faseela | Projects, Design Notes, Drawings, Portals | `assigned` | Restricted to assigned projects and submission portal tracking. |
| **Sales & Business Development** | Junaid, Arshad, Mohamed | Leads, Quotes, Contacts, Companies | `tenant` | Can create and update leads, view commercial quotes for their company. |
| **Lead Generation / Marketing** | Ahmed, Javed, Danish, Shafi, Aysha | Leads, Inbound Inquiries, Feed | `own` | Can view and edit only leads created by themselves; hidden financial totals. |
| **Finance & Accounting** | Rabeeh | Invoices, Quotes, Payments, VAT Records | `tenant` / `group` | Full access to payment certificates, 10% DLP retention, and VAT ledger. |

---

## 3. RLS Function Remediation & Verification

### The Duplicate Function Defect
During the audit, lines 547-596 of `supabase/schemas/02_functions.sql` were found to contain duplicate definitions of `private_is_member` and `private_can` that were appended at the end of the script:
- **Flaw 1:** Required `r.scope = 'tenant'`, which immediately blocked group-level executives (`scope = 'group'`) from accessing tenant records.
- **Flaw 2:** Queried `p.role_id` on the `permissions` table, which caused runtime SQL errors because permissions are mapped via `role_permissions`.

### The Remediation
The duplicate definitions were purged, and the canonical functions were updated to:
```sql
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
```
This guarantees that:
1. Normal staff access is strictly partitioned by `tenant_id`.
2. Group managers access all entities without RLS failures.
3. Provisional or suspended accounts (`status != 'active'`) are blocked from all data access.
