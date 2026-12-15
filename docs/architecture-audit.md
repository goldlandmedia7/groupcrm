# Group CRM Architecture Audit

## Scope and method

This Phase 0 audit inspected the React/TypeScript app, route registrations, Supabase providers, Edge Functions, declarative schema, selected migrations and RLS policies, LiveKit call flow, realtime subscriptions, and current automated checks. Findings below identify verified repository evidence. A live Supabase/LiveKit environment was not available, so database behavior, deployed configuration, and real multi-user realtime behavior remain unverified.

## Current architecture

```text
React 19 + Vite
  └─ React Router / ra-core Admin
      ├─ Desktop and mobile layouts, custom CRM pages and resources
      ├─ React Query persistence and resource hooks
      ├─ Supabase data/auth providers ── PostgREST, Auth, Storage, Realtime
      └─ FakeRest provider for demo/test flows

Supabase
  ├─ PostgreSQL tables, views, functions, triggers and RLS policies
  └─ Edge Functions ── users, meetings, guest admission, messaging integrations
       └─ LiveKit room JWT issuance ── LiveKit SFU
```

## Route and module inventory

Core resources registered in `src/components/atomic-crm/root/CRM.tsx` include deals, projects, leads, contacts, organizations (`companies` resource), notes, tasks, daily reports, conversations, messages, quotations, invoices, feed posts, meetings, sales/users, and tags. Custom routes include My Day, quotes, invoices, feed, messages, portals, performance, settings, profile, login and guest meeting join (`/m/:joinCode`). Feature modules also include global search, project milestones/logs/documents/team, CSV import/export, WhatsApp, Drive, and employee performance. The repository's route registry is the navigation source of truth, but not all routes have the same explicit access wrapper.

## Dependency and data flow

Pages call `ra-core` data hooks. Production data flows through `src/components/atomic-crm/providers/supabase/dataProvider.ts` to `ra-supabase-core` and Supabase. Auth profile and membership mapping lives in `providers/supabase/authProvider.ts`. Demo flows use `providers/fakerest/dataProvider.ts`. Supabase migrations and Edge Functions implement persistence, authorization and server-only secrets. `useRealtimeSync` listens to selected Postgres tables and local browser events. Messenger creates conversation messages and meetings directly through the provider, while LiveKit tokens come from authenticated Edge Functions.

## Severity-ranked findings

| Severity | Evidence | Finding and root cause | Fix plan |
| --- | --- | --- | --- |
| Blocker | `supabase/schemas/01_tables.sql:597` and `:724` | `public.messages` is declared twice with incompatible legacy and conversation-based columns. The schema cannot be applied as one clean baseline and may not describe deployed production. | Reconcile to one canonical table definition after comparing remote schema and every migration. Preserve existing data with an additive/backward-compatible migration and update generated types. |
| High | `src/components/atomic-crm/root/CRM.tsx` custom routes for `/my-day`, `/feed`, `/messages`; compare `/quotes` and `/invoices` wrappers | Several custom routes lack an explicit `CanAccess` wrapper. Navigation visibility alone does not enforce route access. | Add route-level checks based on the approved permission matrix and add role-by-route tests. Confirm matching RLS/API enforcement. |
| High | `supabase/functions/users/index.ts:inviteUser`; `supabase/migrations/20261201000002_tenant_isolation_rls.sql:49` | User invitation checks `sales.administrator`, while the system also models role and tenant membership. Admin semantics and user-facing role options are not demonstrated to agree. | Define one permission source shared by UI and server. Keep server authorization authoritative and verify against deployed policy semantics before changing role responsibilities. |
| High | `src/components/atomic-crm/messenger/MessengerPage.tsx:157-217`; `supabase/schemas/01_tables.sql` duplicate declarations | Active-channel messages have a direct filtered Realtime subscription with cleanup, but schema drift undermines reliable message persistence, ordering and subscription filters. Cross-view global realtime hook does not include messages. | Reconcile schema first, then test multi-user insert/edit, reconnect, ordering, unread state, and channel cleanup against Supabase Realtime. |
| High | `src/components/atomic-crm/meetings/MeetingPanel.tsx:270-290`; `supabase/functions/meeting-token/index.ts` | Token issuance is server-side and checks tenant/project/participant access. The call duration timer starts when token data is received rather than when LiveKit confirms connection. LiveKit production connectivity and room lifecycle have not been exercised end to end. | Drive UI state from LiveKit connection callbacks. Verify host, participant, guest, reconnect and end-room behavior with configured credentials and deployed Edge Functions. |
| High | `src/components/atomic-crm/projects/AddProjectModal.tsx:91-125`; `supabase/schemas/05_policies.sql:471-485` | Project form calls `useCreate` directly and falls back to `engineer_id: 0`; this value can violate the FK to `sales.id`. The role/tenant membership policy allows active tenant members, but the UI fallback can still cause insert failure. | Resolve the auth identity to its `sales.id` or send null when the field is nullable. Test RLS-scoped create and persistence against all three tenants. |
| High | `src/components/atomic-crm/providers/supabase/authProvider.ts` membership embed; `src/components/atomic-crm/providers/commons/canAccess.ts` | Auth maps the first active membership to a role, while app authorization uses a separate hard-coded resource allow map and DB RLS uses SQL helpers. This creates multiple permission sources and can produce Access Restricted mismatches. | Document and converge role resolution and permissions. Add parity tests for UI, Edge Functions and RLS for every approved role. |
| Medium | `src/components/atomic-crm/providers/supabase/dataProvider.ts` | Global search was absent from the Supabase provider although consumers and tests expect it. Its RPC now uses the SQL function's `query`, `resources`, and `max_results` argument names. | Keep provider/RPC contract tests and add a live authenticated search integration check. |
| Medium | `src/components/atomic-crm/dashboard/Dashboard.tsx` | Realtime callback referenced undeclared refetch functions. Bindings are now added. | Keep dashboard refresh test and ensure the subscriber only invalidates active queries where possible. |
| Medium | `src/components/atomic-crm/types.ts:630`; messenger call announcement payload | Message type omitted `tenant_id`, though a call announcement includes it. Type now reflects the persisted payload. | Regenerate or validate DB types from the canonical schema and add compile-time provider contract checks. |
| Medium | `npm run typecheck` and full Vitest run | App typecheck now passes. Focused tests pass. Full suite has 126 failed of 958 tests across 23 failing files, with Windows path assumptions in Claude hooks and two `DataImportButton` failures. | Fix platform-dependent test harness paths and independently investigate the two UI test failures. Rerun all suites on CI's supported OS matrix. |
| Medium | `src/components/atomic-crm/layout/Layout.tsx`, `MobileLayout.tsx`, `src/components/admin/layout.tsx` | Error boundaries exist at shared layouts, but that does not guarantee every custom route has complete loading, empty and recoverable error states. | Audit each route's data states and add route-specific handling where missing. |
| Low | `src/components/atomic-crm/providers/supabase/dataProvider.ts` and `providers/fakerest/dataProvider.ts` | Provider logic has custom methods and legacy `any` usage, increasing mismatch risk between demo and production adapters. | Add shared typed contracts and parity tests incrementally without replacing the providers. |

## Security and authorization assessment

The repo includes tenant-aware RLS policies and helper functions, server-minted LiveKit tokens, and server-only Supabase admin access for Edge Functions. The checks are not yet proven against deployed state. `tenant_memberships` schema/migrations have documented drift, the user invite path uses legacy administrator state, and frontend permission maps can differ from SQL policy semantics. Do not grant more permissions until those sources are reconciled and verified. No production secrets were inspected.

## Functional verification baseline

- `npm run typecheck` passes after local fixes to missing dashboard refetch bindings, the CRM provider type/global-search contract, and the missing message tenant type.
- Six focused test files pass: 21 tests covering provider search, access mapping, project form schema, invite schema, LiveKit service, and meetings page import.
- Full Vitest run: 76 files passed, 23 failed, 803 tests passed, 126 failed, 29 skipped. Failures include Windows path handling in Claude hook tests and two `DataImportButton` UI tests.
- Prettier ran on the edited files and `git diff --check` passed.
- No live Supabase, QA deployment, production deployment, or LiveKit room was exercised. Create-user/create-project persistence therefore remains an unverified user report, not a resolved integration finding.

## Recommended remediation order

1. Compare deployed QA schema against migrations and reconcile the duplicate message table and membership drift without data loss.
2. Fix and integration-test project creation and user invitation with actual authenticated identities, tenant policies, and email delivery.
3. Establish one role/permission contract across route gates, data operations, Edge Functions, and RLS. Add policy tests before changing access.
4. Validate messaging persistence, subscriptions, ordering, unread receipts, reconnect and tenant isolation with two authenticated users.
5. Validate LiveKit call state and guest admission from join link through room exit, including QA environment secrets.
6. Repair full-suite test portability and the two import UI failures, then run build, lint, typecheck and tests in CI.
7. Audit every page for mobile layout, accessibility, and loading/empty/error states. Keep the existing brand and visual system.
8. Only after stability work, perform benchmark research and prioritize relevant capabilities. Avoid adding unrelated CRM modules.

## Unverified production checks

Requires QA access and credentials: migrations applied, RLS behavior per role and tenant, email invitation delivery, Supabase Realtime publication status, LiveKit credential validity and network connectivity, production bundle/environment separation, backup restore drill, monitoring and error tracking, Lighthouse and accessibility measurements.
