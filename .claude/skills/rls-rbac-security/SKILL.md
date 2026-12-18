---
name: rls-rbac-security
description: How to change GroupCRM database access safely - RLS policies, SECURITY DEFINER functions, permission keys, tenant isolation, edge functions using the service role - and how to prove it with rolled-back allowed/denied tests on QA. Use for any migration, policy, grant, trigger, RPC or edge-function change, and whenever a UI error looks like "permission denied" or "0 rows".
---

# RLS, RBAC and database security

Complements `backend-dev` (conventions) and `writing-migrations` (harness
deploy-time migrations). This skill is the investigation and proof workflow.

## Non-negotiable

- RLS stays enabled on every public table. No `USING (true)` except public
  reference data (e.g. `access_permissions` catalogue).
- Every company-owned row has `tenant_id`; policies check membership/permission.
- `SECURITY DEFINER` functions: `set search_path = ''`, fully qualified names,
  a caller check inside (`auth.uid()` for user RPCs, `auth.role() = 'service_role'`
  plus `_actor_id` re-checks for edge-function RPCs), explicit `revoke ... from
  public, anon` and minimal `grant execute`.
- Views: `with (security_invoker = true)`.
- Never trust a user id sent by the browser; use `auth.uid()`.
- Never weaken a policy to make a screen work. A "0 rows"/"permission denied"
  is evidence; find out which rule is right.
- No service-role key in frontend, `VITE_*`, git or logs.
- Audit (`user_access_audit_events`) is insert-only; log permission changes.

## Investigate before changing a table

Run against QA (read-only queries via `npx supabase db query --linked "<sql>"`):

1. Columns and types: `information_schema.columns`.
2. Constraints / FKs / checks: `pg_constraint` (`pg_get_constraintdef`).
3. Indexes: `pg_indexes`.
4. Policies: `pg_policy` (`pg_get_expr(polqual, polrelid)`).
5. Grants: `has_table_privilege('authenticated', '<table>', 'INSERT')`.
6. Triggers: `pg_trigger` + their functions (`pg_get_functiondef`).
7. Functions that touch it: `pg_get_functiondef(oid) ilike '%<table>%'`.
8. Edge functions under `supabase/functions/` and frontend usage (LSP / grep).
9. Existing data that a new constraint would reject (count first).

The schema files may be stale; the live definition wins. When redefining an
existing function, dump the live body and edit that, never retype it.

## Prove it: the rolled-back test pattern

Write the migration, then a test tail, and run `begin; <migration>; <tests>; rollback;`
on QA. Pattern (full example: `supabase/tests/user_lifecycle.sql`):

- create throwaway users in `auth.users` (+ `user_invitations`), memberships with
  real roles (`company_admin`, `sales`) in different companies;
- `pg_temp.act(label)`: `set_config('request.jwt.claims', {"sub","role":"authenticated"})`
  + `set local role authenticated`; `pg_temp.svc()` for service-role RPCs;
- `pg_temp.try(sql)` returns `ok` / `blocked: <reason>`; record expected vs actual;
- cover **allowed** and **denied**: other company, lower role, self-approval,
  direct table writes, expired/ended membership, service-only RPC called by a user;
- end with the equivalence check: `crm_my_permissions()` vs `crm_has_permission` = 0 mismatches.

Only when every check passes: apply with `npx supabase db query --linked -f <migration>`,
then verify the objects exist (functions, `relrowsecurity`, policies). Never
`db push`, `db reset`, insert migration-ledger rows, or hand-edit an applied migration.
Commit the test as `supabase/tests/<name>.sql` (it must raise if any check fails).

## Edge functions

- Validate input with zod; check `requirePermission(actor, key, tenant)` before work.
- Let the database RPC do the authoritative check (with `_actor_id`), in one transaction.
- Deploy to QA only: `npx supabase functions deploy <name> --project-ref nkwewheqnlvaacqhazmo --use-api`;
  confirm `supabase/.temp/project-ref` first; probe without a token -> expect 401.

## Definition of done

Migration file + committed test file, both passing on QA; RLS on; grants minimal;
audit written for permission changes; `docs/assumptions.md` updated for any new rule;
the report lists what was applied to QA.
