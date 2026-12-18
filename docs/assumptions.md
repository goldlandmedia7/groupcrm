# Assumptions

Ambiguous requirements resolved with the safest default, per `CLAUDE.md`.
Each entry names the decision, why, and how to reverse it.

## Meeting admission (fix/meeting-admission-v3, 2026-12-17)

1. **Project members need an invitation and host admission.** Previously
   `meeting-token` let any project member (and any user with any
   `meeting_participants` row, whatever its status) into the room. Now only
   the host, a `meetings.manage` holder in the meeting's tenant, or an
   invitee the host has admitted gets a LiveKit token. To restore direct
   project-member entry, add it to `decideMemberToken` in
   `supabase/functions/_shared/meetingAccess.ts` with tests.

2. **Meetings with `host_id IS NULL` are left unchanged.** Seven QA meetings
   predate the host_id fix; their `created_by` holds a display name, so
   backfilling the host would be a guess. Only `meetings.manage` holders
   (administrators included) can admit or moderate in them.

3. **`meetings.manage` is the "authorized administrator" permission** for
   admitting, declining, inviting and moderating in a meeting the caller does
   not host. Administrators hold it through `crm_has_permission`.

4. **Membership effective dates are enforced** (`effective_from` /
   `effective_to`) for internal tokens, invitations and entry requests, in the
   Edge Functions. RLS helper `crm_is_tenant_member` still checks only
   `status = 'active'`; aligning it is a separate security-backlog item.

5. **A declined or removed participant cannot re-request.** Removal from the
   room marks the row `removed`; neither a declined nor a removed row can move
   back to `waiting`. The host can re-invite only after deleting the row.

6. **Waiting-room refresh uses 3-second polling**, not Postgres Changes:
   `meetings` / `meeting_participants` are not in the `supabase_realtime`
   publication on QA. Polling runs only while a moderator has a live meeting
   open, or while the user's own entry request is pending.

7. **Guest abuse protection is bounded by capacity.** Waiting, admitted and
   joined guests count toward `max_guests`; declined, removed and left guests
   free their seat. There is no per-IP rate limit (Edge Functions have no
   shared store here); a flood of requests fills the waiting room up to
   `max_guests` and is then refused with 409.

8. **Existing 5-digit join codes stay valid.** New meetings get
   crypto-random codes (`GL-XXXX-XXXX`) and room names independent of the
   code. Old codes are not rotated automatically.

9. **The public meet.jit.si fallback was removed.** It joined a public room
   named after `room_name` whenever the LiveKit token was refused, bypassing
   admission. A refused user now sees the reason and a retry button.

## RBAC, chat, projects and leads repair (2026-12-17)

1. **Permissive policies mirror the permission checks.** Tenant tables protected by restrictive `crm_access_*` policies get a permissive policy with the identical `crm_has_permission` expression. Effective access is "has the permission for the row's company", the same as before where `USING (true)` existed, and newly possible where an operation had no permissive policy (projects read/update/delete, all lead operations).
2. **Project creation needs `projects.create` or `projects.manage`.** It also accepted `projects.list`/`projects.view` as a rollout fallback; every QA role with any project permission already has `projects.create`.
3. **Chats are written only through database functions.** `crm_create_conversation`, `crm_add_conversation_participants`, `crm_remove_conversation_participant`, `crm_toggle_message_reaction` and `crm_send_message`; direct inserts into `conversations`/`conversation_participants` stay refused by RLS.
4. **Who manages a conversation.** Its owner/admin participants and CRM administrators; a participant holding `conversations.manage` may also add members. Anyone may leave; the last owner cannot leave while others remain.
5. **Ineligible invitees are skipped, not fatal.** Adding members silently skips people who are not active, enabled members of the conversation's company; the UI reports how many were skipped.
6. **Conversations belong to one company.** The "Group-Wide" option in the new-channel form was removed: it silently created a Goldland conversation.
7. **Direct messages are reused.** Starting a DM with someone you already have an active DM with in that company opens the existing one.
8. **Project references are assigned by the database.** Sequential per company and year (`GL-PRJ-2026-001`), unique per company.
9. **Lead owner is the signed-in user's `sales.id`** (bigint), matching QA. The declarative schema's uuid `owner_id` could never reference `sales.id` and is not used.
10. **Schema drift is not fully resolved.** `supabase/schemas/*.sql` does not describe QA (it lacks `conversation_participants`, `user_notifications`, the access-control tables), and about 50 repo tables are absent from QA. These fixes are delivered as idempotent migrations; reconciling the declarative schema with QA is a separate task.

## Dynamic permissions and Edge Function auth (2026-12-17)

1. Edge Functions verify sessions with the Auth API (`auth.getUser(token)`), not a local JWKS check: QA publishes only an ES256 key, so locally verified sessions signed otherwise were all rejected (401 on user-access, users, merge_contacts, update_password). The verification client never uses the service-role key.
2. The frontend resolves every access check from one `crm_my_permissions()` call, which mirrors `crm_has_permission()` exactly (verified on QA: 0 mismatches over 832 tenant x permission checks for an admin and for an employee with a group-scope role and allow/deny/expired overrides). The UI therefore never shows what RLS refuses.
3. Access checks fail closed: if permissions cannot be loaded, the UI denies. The hard-coded role map (`ROLE_ALLOW_MAP`) is no longer consulted with Supabase; it remains for the FakeRest demo only.
4. Which company's permissions apply: the company selected in the switcher when the user is an active member of it; in the group overview, or for a company the user does not belong to, the default membership (then any active membership). Data visibility is still decided by RLS per row.
5. `TenantProvider` is mounted again around the admin. It had been removed by accident in de19ac31, which made the company switcher a no-op.
6. Role, role-permission and override tables are in the realtime publication; their changes (and membership/profile changes) clear the permission cache and re-run access checks within ~250 ms, without refetching every open view.

## Record-level access (feat/rbac-record-scope, migration 20261218120000)

1. `data_scope` now uses all five values. `own`, `team` and `department` are enforced only on modules whose records have an owner: contacts, contact notes, deals, deal notes, leads, projects, tasks and daily reports (`crm_record_scoped_module`). Every other module keeps company (`tenant`) or `group` scope, and the database, the `user-access` function and the UI forms all reject a narrow scope for them.
2. Owners per table: contacts and tasks use `sales_id`; deals use `sales_id` and `owner_id`; leads use `owner_id` and `created_by`; projects use `created_by`, `engineer_id` and project members; daily reports use `user_id`; notes inherit their parent record's owners plus their author. Records with no owner are visible from department scope upwards, never to own/team scope.
3. Team = the person plus everyone reporting to them directly or indirectly. Department = team plus every active member of the departments the person belongs to or heads. Reporting cycles, self-management and managers outside the company are rejected by a trigger.
4. When several roles or overrides apply, the widest scope wins; a deny override removes access. `crm_permission_scope` agrees with `crm_has_permission` on every user, key and company (0 mismatches over 5,824 checks on QA).
5. Seeded defaults: sales, lead generation, marketing, site engineer and designer roles use "Own + team" on record modules; company manager uses "Department"; admins and finance/HR/viewer roles keep company scope. Admins can change any of this per role in Users & access.
6. Departments previously pointed at customer organisations and were empty; they now belong to an operating company (`tenant_id`).
7. Schema drift: `supabase/schemas/*.sql` is not in sync with QA, so this migration was hand-written and applied with `supabase db query --linked -f`; it is not mirrored into the schema files yet. Fixing the drift is a separate task.

## Task management (feat/task-management, migration 20261218130000)

1. `tasks` stays one table so Atomic's contact follow-ups keep working. `contact_id` is now optional. `sales_id` follows `assignee_user_id`, and `done_date` follows `status` (ticking the Atomic checkbox marks the task done). Both are kept in sync by the `crm_tasks_10_sync` trigger.
2. The workflow is enforced in the database (`crm_tasks_20_workflow`), not only in the UI:
   - putting a task on hold needs a reason;
   - when the person who has to do a task marks it done and it needs review, it moves to `awaiting_review`;
   - only someone other than that person can approve it or send it back, and sending it back needs a comment;
   - only the person who assigned the task (or someone in scope) can cancel it.
   People who assign tasks to themselves can close them directly.
3. People can assign tasks only to colleagues inside their record scope (own, team, department or company). Reading a task also allows the person who assigned it.
4. `task_activity` is insert-only and written by triggers and `crm_add_task_comment`. Nobody can insert, edit or delete history directly.
5. Recurring tasks are weekday sets (ISO 1 = Monday). There is no pg_cron on QA, so today's occurrences are created idempotently (Gulf time) whenever anyone opens My Day, by `crm_generate_recurring_tasks`. A scheduled job can call the same function later.
6. End-of-day reports: one per person per company per day; submitting again replaces it and clears the acknowledgement. The submitter's reporting manager is notified. Reports can be acknowledged only by someone other than the author whose daily-report scope covers the author.
7. Staff roles (sales, lead generation, marketing, site engineer, designer) gained team-scoped task and daily-report permissions so they can use My Day and see their reports' work.
8. Alerts are in-app (`user_notifications`, live bell, browser notification when the tab is hidden and the person allowed it). Email alerts wait for `POSTMARK_SERVER_TOKEN` on QA; WhatsApp alerts are a later phase.
9. My Day and project tasks need the Supabase backend; in the FakeRest demo mode they show a notice instead of demo data. The demo persona list (`TEAM_MEMBERS`) is no longer used outside the FakeRest data generator.

## Form validation and finance/feed alignment (fix/form-validation, migrations 20261218140000 and 20261218150000)

1. Forms validate in the browser (zod schemas next to each modal, shared pieces in `misc/validation/`) and the database re-checks what matters (constraints, triggers and functions). Messages appear under the field, the first invalid field gets focus, saving twice is blocked, and a refused save shows the server's reason and keeps the form open.
2. Quotations and invoices: the tables were missing most columns the screens sent, so saves failed. Numbers (GL-QT-2026-001, GL-INV-2026-001) are always assigned by the database, per company and year. Line totals, VAT, retention, net payable, balance due and status are computed by the database on every write; values sent by the browser are ignored.
3. Payments are recorded only through `crm_record_invoice_payment`: amount above 0 and at most the balance due, 2 decimals, a reference is required, the date cannot be in the future, and the caller needs `invoices.edit` in that company. Each payment is kept in `invoice_payments`. Once money is received the invoice amounts are frozen.
4. TRN (15 digits) and IBAN (AE + 21 digits) are entered on the invoice and prefilled from the company's previous invoice. The invented TRN/IBAN values that were hard-coded in the screens were removed; company finance settings can move to a settings screen later.
5. Feed: the database sets the author from the login (the screen used to sign every post "Navas, Managing Director"). Likes (one per person, `feed_post_likes`) and comments go through `crm_feed_toggle_like` / `crm_feed_add_comment`, so anyone who can read a post can react, and nobody can rewrite authorship, counters or comments directly. Recognition posts name a real colleague from the company; badges are chosen by people, never generated.
6. Project daily logs, documents and team members save only the changed list and wait for the server before closing. The logging engineer defaults to the signed-in person, and the conversion of a lead picks the site engineer from real company members instead of a fixed demo list.
7. Custom authority portals stay in the browser's local storage; links must start with http(s), and stored entries without a valid link are ignored when loading (blocks `javascript:` links).
8. The public sign-up page keeps its basic checks; public sign-up should be turned off in Supabase for production.
