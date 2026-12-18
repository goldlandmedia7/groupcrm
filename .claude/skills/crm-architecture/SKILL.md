---
name: crm-architecture
description: Map of the GroupCRM product (one CRM for Goldland, Abbadi Tech and Casavera) - how every module connects to operating companies (tenants), memberships, roles, permissions, record scope and notifications. Use at the start of any task that spans more than one module, touches who-can-see-what, or when you need to know where a feature lives before planning.
---

# GroupCRM architecture map

GroupCRM is a fork of marmelab/atomic-crm on Supabase. `AGENTS.md` describes the
stock Atomic parts; this skill covers what GroupCRM added. Read it, then open
only the files your task needs.

## The two "company" words (most common confusion)

| Word in code | Meaning |
|---|---|
| `tenants` table, `tenant_id`, `useActiveTenant()` | The **operating companies**: 1 Goldland Contracting, 2 Abbadi Tech, 3 Casavera. Every company-owned row has `tenant_id`. |
| `organizations` table, `companies/` folder | **Client organisations** (Atomic's original "companies", renamed in the database). |

`tenant.tenant_id === null` in the UI means "group view" (all companies the person belongs to).

## Who can do what (the access model)

```
auth.users ──1:1── sales (profile: status, disabled, administrator)
     │
     └── tenant_memberships (one row per company)
            status: provisional | active | suspended | ended
            effective_from / effective_to   ← temporary access
            access_role_id → access_roles → access_role_permissions
                                             (permission_key, allowed, data_scope)
            department_id, manager_user_id  ← team / department scope
     └── user_permission_overrides (allow/deny one key, optional expiry)
```

- Permission keys are `<module>.<action>` (`deals.list`, `users.manage`).
- Data scope: `own < team < department < tenant < group`.
- Database helpers (all `SECURITY DEFINER`, `search_path = ''`):
  `crm_has_permission(uid, key, tenant)`, `crm_permission_scope`,
  `crm_scope_user_ids` (team/department members), `crm_is_tenant_member`,
  `crm_my_permissions()` (what the UI loads), `crm_membership_live(from, to)`.
- The frontend asks `canAccess` (`providers/commons/canAccess.ts`) only to hide UI.
  **The database decides.** Never treat a hidden button as protection.
- Privileged changes (roles, invites, status, offboarding, decisions) go through
  the `user-access` edge function, which calls service-role-only RPCs that take
  an explicit `_actor_id` and re-check permissions.

## Module map

| Module | Frontend | Backend highlights |
|---|---|---|
| Users & access | `access/` | `user-access` edge fn, `crm_assign_user_access`, `crm_offboard_user`, `access_requests`, `access_reviews` |
| Leads | `leads/` | `leads` (owner_id = sales.id), record scope |
| Deals, contacts, client orgs | `deals/`, `contacts/`, `companies/` | Atomic tables + `tenant_id`, `sales_id` |
| Quotations, invoices | `quotes/`, `invoices/` | server-assigned numbers, `crm_record_invoice_payment` |
| Projects | `projects/` | `projects`, `project_members`, reference numbers |
| Tasks, My Day, daily reports | `work/`, `my-day/`, `tasks/` | workflow triggers, `task_recurrences`, `daily_reports`, `user_notifications` |
| Meetings | `meetings/` | LiveKit; see skill `livekit-meetings` |
| Messenger | `messenger/` | see skill `crm-messaging` |
| Feed | `feed/` | `feed_posts`, `crm_feed_toggle_like`, `crm_feed_add_comment` |
| Notifications | `work/NotificationBell.tsx` | `crm_notify(...)` inserts `user_notifications` |
| Realtime refresh | `src/hooks/useRealtimeSync.ts` | `REALTIME_SYNC_TABLES`, `broadcastCrmMutation()` |

Routes are registered twice in `root/CRM.tsx` (two route trees); add new routes to both.

## Facts that are not in the code

- `supabase/schemas/*.sql` does **not** match QA (`docs/assumptions.md`). Recent
  migrations were hand-written and applied with `npx supabase db query --linked -f`.
  Inspect the live QA schema before trusting a schema file.
- Decisions and their reasons are recorded in `docs/assumptions.md` (newest at the end).
- QA project ref: `nkwewheqnlvaacqhazmo`. Never touch production.

## Before planning a cross-module change

1. Name the companies, roles and scopes affected.
2. Find every place the data is read: UI, views, RPCs, edge functions, realtime.
3. Check who can write it today (RLS + triggers + RPCs), not who should.
4. Load `rls-rbac-security` if access changes; `crm-verification` before saying done.
