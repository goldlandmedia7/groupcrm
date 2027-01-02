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

## User lifecycle (feat/user-lifecycle, migrations 20261218160000 and 20261218161000)

1. Temporary access: a company membership can end on a date (at most 180 days ahead), chosen in "Manage access". Access stops at the end of that day (Gulf time) because the permission functions check the dates on every request. No scheduled job is needed for that. `crm_expire_memberships()` then marks expired memberships as ended, audits them and notifies the person and their manager. It runs whenever someone opens Users & access, and a scheduler can call it later. Seven days before the end, the person and their manager get a reminder (once).
2. Membership statuses stay `provisional / active / suspended / ended`. Expired and offboarded memberships become `ended`; the screens tell them apart from the dates and the audit log.
3. Offboarding (Users & access, "Offboard") needs `users.manage` in every company of the leaver, a reason and the leaver's name typed to confirm. The handover person must be active in all of those companies. In one transaction it:
   - deactivates the account, applying the same last-administrator guards as Suspend;
   - moves open leads and deals (not archived), contacts, client organisations, open tasks, active recurring tasks, open projects (site engineer and project members), direct reports and department head roles to the handover person;
   - ends every membership and expires permission exceptions;
   - audits the counts and notifies the handover person.
   Closed records keep their original owner for history. The edge function then bans the login and removes every session, refresh token and two-step login factor, so no device stays signed in.
4. Suspending an account also removes its sessions and refresh tokens (before, only new sign-ins were blocked; existing tokens already lost data access because the permission functions check the account status).
5. Access requests: any active person can ask for one permission in a company they belong to, with a reason and an optional end date (at most 10 requests a day, one pending request per permission). The company's user managers are notified. Approving creates a permission exception through the existing checks: no self-approval, no scope wider than the approver's own, no changes to group administrators. Record-scoped modules are granted with "own" scope, so a wider scope needs an explicit exception from Users & access. Declining needs a reason.
6. Access reviews: a company is "Review due" when it has never been reviewed or the last review is over 90 days old. A review snapshots the people with live access. Each person is kept or revoked (revoking needs a note and ends that company membership). Reviewers cannot revoke themselves or a Super Admin there; those changes go through the Users tab. The review completes when every person is decided.
7. Database checks for all of this live in `supabase/tests/user_lifecycle.sql` (80 checks, rolled back).

## Duplicate check (feat/duplicate-check, migration 20261219120000)

1. Phone numbers are compared as digits only. A leading 00 is dropped, and UAE local forms get the 971 prefix (050…, 04…, and 9-digit mobiles starting with 5), so "+971 50 123 4567", "00971501234567", "050-123-4567" and "501234567" match. Numbers under 7 or over 15 digits are ignored. Emails are compared trimmed and lower-cased.
2. Only people who may add leads or contacts in a company can run the check there. Matches they may open show the name, owner and a link. Matches outside their record scope show only that a record exists and which field matched, never its name, owner or id. This is a deliberate, small disclosure inside one company, so a salesperson does not add a colleague's buyer again unknowingly.
3. The check is advisory: saving is never blocked ("Save anyway"). Archived leads are ignored. When a contact is edited, the contact itself is excluded.
4. Leads keep their stored phone exactly as typed; normalisation happens at lookup time (expression indexes), so no existing data changes.
5. Database checks: `supabase/tests/duplicate_check.sql` (21 checks, rolled back).

## Deal stage rules (feat/stage-rules, migration 20261219180000)

1. Stage rules cover deals, the sales pipeline on the board. No screen changes a lead's stage today, so leads have no rules yet.
2. Per company and stage, a rule lists what a deal needs before it can enter that stage. The choices are amount (above 0), expected closing date, client organisation, at least one contact, description, reason, and a quotation linked to the deal. One rule per stage; it can be paused.
3. The database checks a deal when its stage changes and when it is created, whether the change comes from the board, the edit form, an import or the API. The error lists what is missing. Deals already in a stage are not re-checked when other details change, so a rule added later never locks existing deals.
4. The board asks the database before moving a card. When details are missing, it shows "To move this deal to Won, add: …" and the card stays where it was. If the server refuses a move anyway, the error is shown and the board reloads (before, a failed move was silent).
5. Rules are managed by people who can edit every deal of the company (deals.edit at company or group scope) or who hold deals.manage. No role permission changed. Everyone else, including other companies and anonymous visitors, cannot read them.
6. Approval before a stage (Zoho's "approval transition") is not built. It belongs with the generic approvals item on the roadmap. The existing `stage_transitions` seed table is left unused and unchanged.
7. Database checks: `supabase/tests/deal_stage_rules.sql` (22 checks, rolled back).

## Direct calls (feat/direct-calls, migration 20261219210000)

1. A new permission, Calls ("calls.create" to start calls, "calls.list" for one's own history), is granted to every built-in role except Viewer, at company scope (Super Admin: group). Admins change it per role in Roles or per person in Exceptions; a "deny" exception removes calling from one person. Its scope decides whom you may ring: company, or narrower (team, department, own) when an admin sets it.
2. Anyone active can receive a call, Viewers included, but only in a company they share with the caller. Suspended or disabled people cannot be called. Calls across companies need group scope (Super Admin by default).
3. A call is a LiveKit room of kind "call", created by the database, closed to guests. Accepting admits the callee to that room, so the existing meeting-token function lets them in unchanged.
4. A call rings for 45 seconds, then it is "missed" and the callee gets a bell notification. If the caller cancels while it rings, the callee also gets "Missed call". Expiry runs whenever either side acts or the ring timer ends, so no scheduled job is needed. Answered calls left open over 2 hours are closed.
5. One ringing call per person at a time; someone on another call shows as busy. A caller can start at most 10 calls in 10 minutes.
6. Only the two people on a call can see it. There is no recording, no online or presence status, and no call analytics (rule 7). The ring tone is generated in the browser; browsers may keep it silent until the person has clicked the page once, and the ringing card still shows.
7. In the Messenger, the call buttons of a one-to-one chat now ring the other person. Group chats keep starting a group call room as before. The Call button in the top bar is shown only to people with the Calls permission; the database checks it again on every call.
8. Database checks: `supabase/tests/direct_calls.sql` (30 checks, rolled back).

## Adding employees with a password (fix/user-setup-password)

1. When adding a user, the admin chooses how they sign in: "Set a password now" (default) or "Email them a setup link". With a password, the account is confirmed at once and the person can sign in straight away; emailing a setup link as well is an optional tick box.
2. An admin-set password needs at least 10 characters with a letter and a number, is checked by the server too, and is never stored by the CRM, logged or audited. A "Generate" button creates a random 14-character one without look-alike characters.
3. At first sign-in the person is asked to choose their own password before the CRM opens. This prompt is a convenience (the flag sits in the person's own account data), not a security boundary.
4. Setup and reset emails now say which site to open: the CRM site the admin or person is using, accepted only for our own domains. The email template adds `/auth-callback.html`; a link that lands on the home page instead (Supabase's default template) is forwarded there. Supabase still refuses a link address that is not on the project's Redirect URLs list and falls back to its Site URL, so QA's Authentication settings must list the QA site (see the PR notes).

## Trusted devices for two-step login (feat/trusted-devices, migration 20261219230000)

1. After entering the authenticator code, "Trust this device for 30 days" (ticked by default, with a warning for shared computers) lets that browser skip the code at later sign-ins for 30 days. Other browsers and phones still ask.
2. The browser keeps a random 256-bit token; the database stores only its SHA-256 hash, which users cannot read. A token works only for the person it was issued to, and only from a session that entered the code (aal2) can a browser be trusted. At most 10 trusted browsers per person.
3. The session on a trusted browser stays at Supabase level aal1. The access-management function accepts the trusted-device token in place of aal2 for admin actions, checked on the server each time.
4. People see their trusted browsers in Profile, Security and can forget them all. Suspending, offboarding or an admin's two-step reset also forgets them. Removing an authenticator still needs a fresh code (Supabase requires aal2 for that).
5. Risk accepted: anyone who can use that browser profile within 30 days skips the code, as with "remember me" elsewhere. The token sits in the browser's local storage, so a script running inside the CRM page could read it; such a script could already act as the signed-in person.
6. Database checks: `supabase/tests/mfa_trusted_devices.sql` (16 checks, rolled back).

## Branded account emails (feat/branded-auth-emails)

1. Password setup and reset emails use one template (`supabase/templates/recovery.html`) headed with the employee's company: the default company chosen when the admin adds them (`company_name` in the account data). Accounts made before this show "Goldland Group".
2. The sender (address and display name) comes from the SMTP settings in Supabase Authentication, which hold one sender for the whole project. A different sender name per company would need the CRM to send these emails itself; not built.
3. SMTP credentials are entered only in the Supabase dashboard, never in the repository or the frontend.

## Mobile and tablet layout (feat/mobile-responsive)

1. Below 768 px every page sits in one mobile frame: a top bar with the page title, search, calls and notifications, padded content, and the bottom bar. Pages built only for desktop (Quotes, Invoices, Projects, Messages, Feed, Meetings, Performance, Portals, Users & access) were shown before with no header, no menu and content touching the screen edge. A page that renders its own `MobileHeader` still controls its header; the others get their module's title, and a back button on detail pages.
2. The bottom bar is Dashboard, My Day, the create button, Messages and More. Contacts, Tasks and Settings moved into More, which lists every module plus Profile, Request access, Changelog, the operating-company switcher, theme and Log out.
3. Before this, on a phone the company switcher, theme and Log out existed only on the Settings page, which needs the admin `configuration: edit` permission, so other employees could not log out from a phone. More now offers them to everyone. The Settings route keeps its permission check unchanged; "Users & access" and "Settings" in More use the same checks as the desktop menu.
4. `/leads` is not in any menu: nothing in the app linked to it and the deals pages are already called "Leads". The menu item "Leads" opens `/deals`, as on desktop.
5. Tablets (768 to 1023 px) use the desktop layout, where the module tabs did not fit and disappeared. There the tabs collapse into one menu, and keyboard shortcuts, refresh and the app name show from 1280 px.
6. The Leads (deals) board keeps columns readable and scrolls sideways with snap points when they do not fit, on any screen size. Modals that are taller than the screen now scroll from their top, so the title and close button can always be reached.

## Meeting lifecycle and reminders (fix/meetings-auto-end-empty, feat/meetings-livekit-webhook, feat/meeting-reminders)

1. A meeting is "live" only while its LiveKit room has people in it. LiveKit is the source of truth: the `meeting-livekit-webhook` function ends a meeting on `room_finished`, and `meeting-sweep` (run when the Meetings page opens) ends live meetings whose room is empty after a 10-minute start grace. If LiveKit cannot be reached, nothing is ended. Leaving a call never ends it for the others; only the host's "End for everyone" does.
2. Automatic ends are audited as `meeting.auto_ended`. The audit log requires an actor: the sweep records the signed-in caller, the webhook records the meeting's host with `automatic: true`. Meetings without a host are ended but not audited (logged server-side instead).
3. Reminders are in-app notifications 15 minutes before a scheduled meeting, for the host and colleagues whose invitation is `invited` or `admitted`, once per person per meeting (`meeting_reminders_sent`). Disabled, suspended or deleted accounts get none. Email reminders are not sent yet: no email provider is configured on QA.
4. Reminder times are shown in the meeting's time zone; an unknown zone name falls back to Asia/Dubai rather than failing the job.

## Lead to project conversion (feat/lead-to-project, migration 20261221230000)

1. A lead (the `deals` table, shown as Leads) becomes a project only after the client pays an advance. The advance (amount, date, method, reference) is recorded on the project when converting; it must be above zero, not dated in the future, not above the contract value, and needs a reference unless paid in cash.
2. `crm_convert_deal_to_project` does the conversion in one transaction: creates the project linked to the lead (`projects.deal_id`), stores the advance, and moves the lead to WON with `converted_at`. It runs with the caller's own rights, so it needs `projects.create` and edit rights on that lead (record scope included), and company stage rules for WON still apply. A lead converts once (unique `deal_id`).
3. Dropping a lead on the Won column opens the conversion instead of moving the card; cancelling leaves the lead where it was. The lead page has "Convert to project", or a link to the project once converted; the project shows its advance and a link back to the lead.
4. The previous conversion was broken on QA: it wrote `deal_id` and `company_id` to projects (columns that did not exist) and set the stage to lowercase "won", which is not one of the lead stages.
5. The advance is kept on the project, not as an invoice payment: leads usually have no invoice in the CRM when the advance arrives. If the advance is later invoiced, record it on that invoice as usual.
6. Project creation is audited with the lead and the advance; later changes to the advance are audited as project updates. Database checks: `supabase/qa-checks/lead_to_project_conversion.sql` (17 checks, rolled back).

## Quotations are sent to leads (feat/quotes-for-leads)

1. A quotation is linked to a lead (enquiry, `quotations.deal_id`), not a project: a project only exists once the client has paid the advance on an accepted quote. The New Quotation form lists the selected company's open (not archived) leads; "No lead" is allowed.
2. Choosing a lead fills the client organisation and the lead's first contact (name, email, phone) only into fields that are still empty, so typed values are never overwritten.
3. No database change: `quotations.deal_id` (FK to deals, on delete set null) already existed on QA. Older quotes that only carry `project_id` / `project_name` still show their project.
4. Not yet done: copying the lead's quotes onto the project when a lead is converted.

## Printed quotations and invoices on company letterhead (feat/quote-letterhead)

1. Goldland quotations and tax invoices print and save as PDF on the Goldland letterhead, A4. The full letterhead page sits behind every printed page; each page keeps 53mm clear at the top and 28mm at the bottom so text never overlaps the header or footer artwork. Table headers repeat on each page and rows are never split.
2. The letterhead is chosen by the document's `operating_company`. Abbadi Tech and Casavera have no letterhead yet, so their documents print on plain paper with the company name and no stamp. Adding theirs means one entry in `documents/letterheads.ts`.
3. The Goldland stamp with the authorised signature is printed on every Goldland quotation and invoice, drafts included, because drafts are what gets sent to clients today.
4. The stamp and letterhead are bundled app assets (hashed file names), not files in `public/`. Like any asset they can be downloaded by anyone who has the app's address; they are also on every document sent to clients.
5. The printed invoice no longer falls back to a sample bank name and IBAN; bank details print only when the invoice has them.
6. "Print / Save PDF" shows only the document (the app behind the dialog is hidden) and names the saved PDF after the document number.

## Quotations page (feat/quotes-redesign)

1. The page follows the Projects list layout: title and one-line description, search, company filter and "New quotation" on the right, status chips with counts, a table on wide screens and cards on phones.
2. The summary shows drafts, awaiting client (sent), approved and win rate (approved out of approved plus rejected), for the company selected. The VAT total was dropped: it is not a pipeline figure.
3. A draft or sent quotation past its "valid until" date is flagged "Expired"; the status itself is not changed automatically.
4. Status can now be set to any of draft, sent, approved and rejected from the row menu or the quotation view (the database allows all four; before, only "approved" could be set). A status change sends only the status, not the whole record.
5. The WhatsApp message is written as a short letter to the client and is the same from the list and from the quotation view.
## Lead and project discussions (feat/record-discussions, migration 20261222100000)

1. Every lead and every project can have one discussion: a Messenger chat linked to the record (`conversations.discussion_deal_id` / `discussion_project_id`, unique). It is created the first time someone presses Discuss (or Start discussion), so records nobody talks about get no empty chat.
2. Members: the lead's owner and assignee, or the project's creator, engineer and team members, plus whoever opens it. Anyone who can see the record (its list permission and record scope, via `crm_can_access_record`) may open and join it; the same "Record not found" answer is given for a missing and a hidden record. Sending still needs `messages.create` in the record's company. Only active, enabled members of the record's company are added.
3. Nobody owns a record's discussion (the opener is a member), so it cannot be renamed or deleted by whoever happened to open it first; administrators still manage it.
4. Only the database functions may link a chat to a record or create a lead chat; direct writes from the app are refused, so a discussion cannot be taken over before its team opens it.
5. Converting a lead to a project moves its discussion to the project (type becomes project, history kept), and the project team is added. The lead page keeps opening the same chat. Adding someone to the project team, changing the engineer, or changing a lead's owner adds that person to the discussion.
6. Notifications reuse the existing message trigger: every message notifies the other members (bell and Messenger unread counts). Being added notifies the person too.
7. The lead and project pages show the latest three messages of the discussion; people who are not members yet see "Join discussion" (messages stay members-only).
8. In demo mode (no Supabase backend) the Discuss button and panel are hidden.
9. Database checks: `supabase/tests/record_discussions.sql` (22 checks, rolled back on QA).
## Editing and deleting projects (feat/project-edit-delete)

1. The project page has Edit and Delete buttons, shown only to people whose role allows `projects.edit` / `projects.delete`. The database enforces the same rules. Editable: name, contract value (this is the project budget; no separate cost budget), start date, target handover, status, project lead, site location and scope summary. The stage keeps its own stepper, which is now disabled for people who can only view.
2. A project's company, reference number and creator never change after creation; the database refuses it.
3. Built-in roles: only Super Admin may delete projects (company admins edit but do not delete). This was already the role setting and is unchanged; a Super Admin can grant deletion to a role in the role editor.
4. Safe delete: a project with linked invoices or quotations cannot be deleted, so money records never lose their project. The app offers "Mark as cancelled" instead. Deleting removes the project's team list and unlinks (keeps) its tasks, chats, meetings and messages.
5. Edits to key fields (with before and after values) and every delete are written to the audit log as `project.updated` / `project.deleted`. Daily log, milestone and document edits are not audited here.
6. "Assigned Engineer" showed fixed sample names chosen by ID number; it now shows the real project lead from the team list, or "Not assigned".

## Project edit fixes and the Cancelled chip (fix/project-edit-budget)

1. Most projects on QA came from the sheet import with no handover date and a budget of 0 (134 of 136). The edit form required a handover date, so none of them could be saved, budget included. Start and handover dates are now optional when editing; a cleared date is saved as empty instead of silently keeping the old one.
2. The budget (contract value) field accepts "1,500,000" or "1 500 000"; anything else that is not an amount with at most 2 decimals is refused with a message. Before, the number field turned text with commas into an empty value, which was saved as 0. The field shows the amount as "AED 1,500,000" while typing. The same rule applies on New Project.
3. A budget of 0 opens as an empty field (0 is what an import without a budget holds).
4. Cancelled is a status, not a workflow stage. The Projects list shows it as a ninth chip, "9. Cancelled", after the eight stages; cancelled projects are left out of the stage counts and stage filters and are listed after the live projects. No database change.
## Portals page layout (feat/portals-ui-refresh)

- The page follows the Projects list pattern: title and subtitle, actions on the
  right, search and company filter, category chips, card grid. The counter cards
  ("100% Verified", "24/7 Smart") and the large notice were removed: they showed
  no real data. The credential rule stays as one line under the filters.
- Chip counts follow the company filter, so a count always matches what the chip shows.
- Portals added by the team stay in this browser's storage (as before). Saved
  entries are re-checked on load: an entry without a name or an http(s) link is skipped.
- A team-added portal no longer gets an invented checklist or invented office hours;
  it shows only what the person entered.
- Hotlines accept short toll-free numbers (800 900, 993); the general phone rule
  needs 7 digits and rejected the form's own example before.
- Phone sizes: buttons and inputs are 40 px tall below the `sm` breakpoint, inputs use
  16 px text so iOS does not zoom, and the hotline is a tap-to-call link.

## Managing conversation members (feat/chat-members, migration 20261222120000)

1. Members of a conversation can be added and removed by: CRM administrators; the conversation's owners and admins; members holding `conversations.manage` in its company; and, for a lead or project discussion, anyone who may edit that lead or project (`deals.edit`/`deals.manage` or `projects.edit`/`projects.manage`, with the same record scope as editing it). Before, adding and removing used different rules and lead/project discussions could only be managed by administrators, because they have no owner.
2. Renaming and deleting a conversation still follow the owner/admin rule (`crm_can_manage_conversation`); record editors only manage membership.
3. Someone removed by another person (`conversation_participants.removed_by`) cannot rejoin a lead or project discussion from the record page; they are told to ask someone who manages it. Leaving by choice still allows rejoining. Being added back, or becoming the project engineer, a team member or the lead owner, clears the removal.
4. Owners still cannot be removed by anyone but an administrator, and direct messages still cannot gain members.
5. The members dialog asks the server who may manage (`crm_can_manage_conversation_members`) and falls back to the role rule if it cannot answer.
6. `supabase/tests/record_discussions.sql` now prints pgTAP output like the other database tests, so `supabase test db` can run it.
## Projects list layout (feat/projects-list-redesign)

1. The Projects page follows the Quotations layout: a plain title, four figures
   (open, needs attention, completed, contract value), stage chips, then a table on
   wide screens and cards on phones.
2. "Needs attention" counts open projects that are delayed, on hold, or past their
   target date. Cancelled projects are left out of every figure.
3. The company name is shown on a row only when projects from more than one company
   are in view; the coloured company pills were removed.
4. A contract value of 0 (common for imported projects) shows as "Not set", not "AED 0".
5. The stage dropdown was removed because the stage chips do the same job; the status
   dropdown stays.

## Editing and deleting quotations and invoices (feat/quote-edit-delete)

1. Quotations and invoices can be edited and deleted like projects. Who may do
   it comes from the existing permissions: `quotations.edit` / `invoices.edit`
   (sales, accountants, managers, company admins) and `quotations.delete` /
   `invoices.delete` (Super Admins and group administrators only).
2. Editing keeps the document number, the issuing company, the issue date of a
   quotation and its status; the server recomputes every total. A quotation keeps
   its own payment schedule when edited.
3. A quotation that has been invoiced (an invoice in the same company quotes its
   number) cannot be deleted, and its items, VAT and schedule cannot change; its
   client details, notes and status still can.
4. An approved quotation cannot be deleted: the client accepted it. The delete
   dialog offers "Mark as rejected" instead; it can be deleted after that.
5. An invoice with any payment recorded cannot be deleted, so money received is
   never lost. Its amounts and issue date are already frozen after the first
   payment; client details, due date, bank details and notes can still change.
   A credit-note flow would be the proper way to reverse an issued tax invoice;
   it is not built yet.
6. Every edit and delete is written to the audit log and shows in the record's
   history (existing `crm_quotations_audit` / `crm_invoices_audit` triggers).
## Mobile app (feat/mobile-app)

1. Connect ships to phones as an installable web app (PWA): the same build as the
   website, so every module and every fix reaches phones on the next deploy with
   no app-store release. A native store app (Capacitor or a Trusted Web Activity
   wrapper) is a separate decision: it needs Google Play / Apple developer accounts.
2. App icons are generated from the Connect emblem in
   `public/logos/connect-crm-platform-light.png`; maskable icons keep the emblem in
   the safe zone on the emblem's own dark green. They are left out of the offline
   precache (the phone keeps its own copy once installed).
3. The install card shows on phones only: Chrome's install dialog where the browser
   offers one, Add to Home Screen steps on iPhone and iPad. "Not now" hides it for
   30 days; it never shows inside the installed app.
4. System notifications go through the service worker (the only way an installed
   app shows them on Android and iPhone) and open the related page when tapped.
   Alerts for a closed app come through Web Push (see "Push notifications" below).
5. Offline, a banner says changes are not saved. Data is not queued for later
   sending: a save made offline fails with its normal error.

## Push notifications (feat/web-push)

1. Alerts reach a device even when Connect is closed, through Web Push. A person
   turns it on per device from the bell menu ("Get alerts when Connect is closed");
   the browser asks for permission only then. On iPhone and iPad it works only in
   the installed app (iOS 16.4 or later), so the menu shows the Add to Home Screen
   steps instead.
2. Every alert row in `user_notifications` is pushed; there are no per-type
   settings yet. An alert already read by the time the sender runs is skipped.
   Calls and messages are sent as high urgency.
3. The database trigger sends only the alert id to the `push-send` edge function
   (through pg_net, with a shared secret kept in Vault); the function reads the
   alert with the service role. The push itself carries the title, up to 160
   characters of the body and the page to open, encrypted for the device.
4. `push_subscriptions` rows belong to one person. People can see and remove only
   their own devices; saving goes through `crm_save_push_subscription`, so a
   browser that someone else signs into moves to that person. Signing out
   removes this device, so the next person on a shared device gets no alerts
   meant for the previous one.
5. A device the push service reports as gone (404/410), or that failed 10 times in
   a row, is removed. Alerts not delivered within 24 hours are dropped.
6. The VAPID key pair lives only in edge-function secrets (`VAPID_KEYS_JSON`,
   `VAPID_SUBJECT`); the browser gets the public key from the authenticated
   `push-config` function, never from a `VITE_` variable. Changing the keys makes
   every device turn alerts on again.
7. Sending uses `jsr:@negrel/webpush@0.5.0` (MIT, pinned). Its author notes it has
   not had an independent cryptography review; it implements the standard
   RFC 8291 / RFC 8292 message encryption and VAPID signing.

### Reliable alerts (feat/reliable-alerts, migration 20261231120000)

1. While Connect is open, a new alert chimes if the person is using the page, and
   shows a system notification if they are in another tab or program, also when the
   page is still visible behind it. Chat messages are included. An alert that
   arrives both live and as a push shows and sounds once.
2. A bar on every page except Messages asks people to turn alerts on for this
   device ("Not now" hides it for 7 days). A device that already allowed
   notifications is subscribed at the next visit without asking again, unless the
   person turned alerts off there.
3. A call alert stays on screen and is delivered only while the call rings
   (45 seconds). A missed call replaces it. Tapping it opens the answer card; a
   person still has to press Accept. If the call is answered on another device, a
   closed device may show it until the 45 seconds are over.
4. The sound of an alert while Connect is closed is the device's own notification
   sound; websites cannot choose another one or ring continuously.
5. A browser that is fully closed on a computer gets alerts only if it may keep
   running in the background; otherwise they arrive when it is next opened.
6. New alerts: meeting invitation, project assigned (new engineer, or a person
   added to `project_members`) and payment recorded (to the invoice's creator, if
   they may still see invoices). Names typed in a project's Team tab are not linked
   to a login, so they raise nothing. Nobody is told about their own action.
7. "Send a test alert" in the bell menu goes the whole way a real alert goes.
8. The Android app (APK) cannot receive Web Push. It needs Firebase Cloud
   Messaging and a Firebase project owned by the company; not built yet.

## Change history (feat/record-history, migration 20261223100000)

1. Who changed what is written by database triggers into `user_access_audit_events`
   (insert-only), so every change is recorded whether it comes from the app, an
   import or an RPC. Changes with no signed-in person (system jobs) are not logged.
2. Recorded: projects (fields, plus milestones, daily log, team and documents as
   added / removed / changed items), project comments and reviews, leads (`deals`),
   quotations and invoices. Moving a lead on the board (`index`) is not logged.
   Quotation line items and payment terms are logged as "changed", not copied.
   Text longer than 1000 characters is cut in the log.
3. A person can read a record's history exactly when they can open the record: the
   read policy checks the record through its own RLS. Other audit events (access
   changes, meetings) stay readable only with `audit.list` / `audit.show`.
4. History starts when the migration is applied, except for projects, which were
   already audited.
5. Shown as a History tab on projects and a collapsible History section on leads,
   quotations and invoices (loaded only when opened). Bank IBANs are not logged.

## Master quotation terms (feat/quotation-master-terms, migration 20261223180000)

1. Each operating company has one master "General terms & conditions" template,
   kept as numbered versions in `quotation_terms_versions`: at most one draft and
   one published version per company. Publishing archives the previous version.
   Published and archived versions never change; a "restore" copies one into the
   draft, which must be published again.
2. Editing and publishing need the new `quotation_terms.manage` permission
   (Super Admin group-wide, Company Admin in their company, by default; managed in
   Users & access). Publishing and restoring go through `crm_publish_quotation_terms`
   / `crm_restore_quotation_terms` and are written to the audit log. Status,
   version and authorship columns are not writable by the browser.
3. A new quotation gets a frozen copy (`terms_snapshot`, `terms_version_id`) of its
   company's published version, set by the database on insert. Edits never change
   it. Quotations made before this change keep their free-text terms (`notes`) and
   show them as before.
4. Introduction, closing statement and the signatory line are part of the master
   template, because they are the same on every quotation.
5. Scope of works, exclusions and the payment schedule belong to each quotation;
   nothing is copied from earlier quotations. A milestone is a percentage or a
   fixed amount: fixed amounts are taken first, percentages split the rest and must
   make 100%; a fixed-only schedule must equal the total. Commonly used scope and
   exclusion items can be saved as company suggestions (`quotation_snippets`) and
   are only added when someone picks them.
6. Goldland's published version 1 is seeded from its approved quotation wording
   (GLE-412) with spelling and grammar tidied and the meaning unchanged. Abbadi Tech
   and Casavera have no master terms until an administrator publishes some.
7. Quotations stay in AED. Other currencies are not offered yet, because the
   quotation totals, invoices and WhatsApp messages all assume AED.
## Overdue reminders (feat/overdue-reminders, migration 20261223170000)

1. Once a day at 08:00 Dubai time (pg_cron, `0 4 * * *` UTC) each person gets at
   most one in-app notification per company for each kind of late work, also sent
   as a web push: overdue tasks, missed lead follow-ups, overdue invoices. A digest
   ("3 overdue tasks", with the oldest due date) rather than one alert per item, so
   a backlog never floods anyone and the first run is safe.
2. Who is reminded: tasks - the assignee, for open tasks (to do, in progress, on
   hold, awaiting review) due before today; follow-ups - the lead's owner, else its
   creator, on the Leads board (`deals.next_follow_up`) and the owner in the lead
   inbox (`leads.next_followup_at`), skipping archived and won/lost/junk leads;
   invoices - the person who created the invoice, while a balance remains after
   the due date. Assumed until finance asks otherwise: the creator chases payment.
3. A reminder goes only to active accounts that still hold the module's list
   permission in that company (`crm_has_permission`), so leavers and people whose
   access changed are not told about records they can no longer open.
4. `reminder_digests_sent` (person, company, kind, day) makes the job safe to rerun:
   a second run on the same day sends nothing. People can read only their own rows;
   nobody can write it except the job. The function runs only from the scheduler
   or the service role and refuses any day other than today.
5. Clicking a reminder opens My Day, Leads or Invoices. The notification bell accepts
   a page path only from a fixed list.
6. Not changed: an invoice's stored `status` only becomes "overdue" when the invoice
   is next saved; the reminder checks the due date and balance directly.
## Shared calendar v1 (feat/shared-calendar)

1. `/calendar` reads four existing sources through the data provider, one request
   per source for the visible month grid: tasks (`due_date`), lead follow-ups
   (Leads board: `deals.next_follow_up`, the column the lead form saves; lead
   inbox: `leads.next_followup_at`), expected closings
   (`deals.expected_closing_date`) and meetings (`scheduled_start`). Archived leads
   are left out. No new table, view or migration: each table's row
   security decides what a person sees, and the company switcher narrows it.
2. The page is guarded by the existing `my-day.view` permission (it is part of the
   personal workspace) instead of a new `calendar` permission, which would need a
   migration. Each item type also needs that module's `list` permission
   (`tasks`, `leads`, `deals`, `meetings`); types the person cannot open are not
   requested and their filter chip is hidden.
3. "Mine" means: tasks assigned to me, Leads board items I own or created
   (`owner_id` or `sales_id`), inbox leads I own, meetings I host or was invited to. "Everyone I can see" drops that filter, not the security rules.
4. Left out: cancelled tasks and meetings; follow-ups and closing dates of leads or
   deals that are won, lost or junk. Each source returns at most 500 items a month.
5. View-only in v1: no drag to reschedule, no week/day time grid. Month view on
   desktop, agenda list by default on phones; month, view, scope and types are kept
   in the URL.
## Real project timeline, no automatic award (fix/real-gantt-no-auto-award)

1. The project Gantt tab shows only real data: milestones on their due date and the
   project's own tasks (`tasks.project_id`, same source as the Project Tasks tab)
   from when they started (else were created) to their due date. Items without a
   due date are counted, not drawn; cancelled tasks are left out. The invented
   construction phases, estimated progress percentages, "critical path" labels, the
   fixed Oct 2026 - Jan 2027 range and the fixed "today" are gone.
2. Tasks are no longer matched by their text containing the project name; only the
   `project_id` link counts, so unrelated tasks no longer appear.
3. The Gantt is read-only. Milestones are ticked off on the Milestones tab (which
   also updates project progress) and tasks on the Project Tasks tab.
4. The dashboard "Top Contributor" widget, which picked a person automatically from
   a task/deal score, is removed (security rule 7). People recognise colleagues
   through appreciation posts in the company feed instead.
## Project files and the Company Drive (feat/files-storage)

Chosen defaults while the client confirms the details:

1. Files live in the private Supabase Storage bucket `crm-files`; the database
   holds only their details (`files`, `file_folders`). Lists never load file
   bytes, so the drive's size does not slow the CRM. Working CAD files can stay on
   the office NAS; the CRM keeps the official issued documents.
2. Project files follow the project: whoever can see the project sees its files,
   whoever can edit it (`projects.edit` in their record scope) uploads, renames,
   moves and deletes them.
3. Each company has one Company Drive. Every built-in role may see its own
   company's drive (`drive.list` / `drive.view`); admins and managers
   (`super_admin`, `company_admin`, `company_manager`) manage it (`drive.manage`).
   Roles can be changed in Users & access.
4. A project gets six standard folders the first time someone who may change its
   files opens them: Drawings, Submissions, Authority Comments, Approvals and NOC,
   Site Photos, Handover.
5. Allowed types: PDF, Office, text/CSV/RTF, images (incl. HEIC/TIFF), DWG/DXF/DWF,
   ZIP, MSG/EML and KMZ. Programs and web pages (exe, html, svg, ...) are refused.
   A file may be up to 5 GB in the database rule; the real limit is the project's
   upload limit (50 MB on the free plan until the Pro plan is active).
6. Deleting moves a file to the trash, restorable by those who may change it.
   Purging the trash after 30 days and cleaning abandoned uploads are later steps.
7. Downloads go through the `file-download` Edge Function: it reads the file as the
   user (row security decides), returns a 5-minute signed link and audits the
   download. Only PDFs, images and text open in the browser; other types download.
8. Uploads, deletions, restores, folder deletions and downloads are written to the
   audit log. A folder can only be deleted when it is empty.

## Work shifts (migration 20261229170000)

1. People clock themselves in, on break, onto a project and out. Times come from the
   server and cannot be edited from the browser. Nothing else is monitored.
2. Who sees hours follows daily reports: the person, their managers (team or
   department) and company administrators. Colleagues do not see each other's hours.
3. A person has one open shift at a time across all companies. A shift belongs to the
   Dubai date it started on.
4. A shift open for more than 16 hours is a forgotten clock-out: it counts no hours
   until a manager corrects it. The next clock-in closes it and flags it.
5. A correction needs a reason, keeps the old times in the audit log and notifies the
   person. Only system administrators can correct their own shift.
6. Daily reports and project daily logs read the hours live from the shifts, so a
   correction shows there too. Breaks are never counted as worked time.
7. There is no overtime, leave, roster or payroll calculation.
8. Deploy order: apply the migration before the website. The live-update channel
   subscribes to `work_shifts`, which must already be in the publication.
## Tag and favicon list rules (migration 20261229150000)

1. Tags are shared by all companies and used only on contacts. Adding or changing one
   needs `contacts.create` or `contacts.edit` in at least one of the person's companies.
2. Deleting a tag affects every company, so it needs group-wide `contacts.manage`
   (administrators have it). The app has no delete button for tags today.
3. The favicon exclusion list is read-only for signed-in people.

## Local signing key

`supabase/signing_keys.json` is created on each computer by
`scripts/ensure-signing-key.mjs` (run by `make start-supabase` and CI) and is not in
git. The key that was in git must be treated as public: never import it into a hosted
Supabase project.
## Phone rotation and push reliability (fix/mobile-rotation-push)

1. A touch device whose screen's short side is under 768px always gets the phone
   layout, in both orientations, so turning it never swaps the app and loses unsaved
   forms or a call. This includes small tablets (such as iPad mini); larger tablets
   and computers still follow the window width.
2. Production never unregisters the service worker: doing so also deletes the
   device's push subscription. Only the development server cleans up old workers.
   A device that already lost its subscription is not re-subscribed automatically,
   because it looks the same as one where the person turned alerts off.
3. Pages, charts, the lead board and the video-call library download when first
   used, not at startup. The call screen starts downloading while a call rings. The
   service worker still stores every page, so they open offline after the first visit.
4. After a deployment, a page that can no longer be downloaded reloads the app at most
   once a minute (it was once per session, too few for an app that stays open).
5. `npm run test:phone` opens the production build as an Android phone and as an iPhone
   (Playwright WebKit, close to Safari but not a real device) and fails above 780 KB of
   compressed startup JavaScript. CI runs it on every pull request.
## Phone app (feat/android-app)

1. The store app is the same web build inside a Capacitor shell, for staff only. The
   app id `ae.goldlandcontracting.connect` becomes permanent once published.
2. `npm run app:build:qa` builds it against QA, without the service worker. There is no
   production app build until its site address is set on purpose.
3. Links sent from the app (guest meetings, password resets) use the website address.
   The app's own addresses may call the edge functions but never appear in emailed
   links; those fall back to the project's Site URL.
4. Calls must ring when the app is closed. The one maintained Capacitor plugin for this
   is MPL-2.0, outside the project's licence rule, so that part will be our own code.

5. The APK is a test build and is not handed out: it holds a fixed copy of the app
   and gets no alerts while closed. People install Connect from the website instead.

## App updates (feat/reliable-alerts)

1. A new version downloads in the background and waits. A card on every page says it
   is ready; it loads only when the person taps Update, so no form is lost. "Later"
   hides it for an hour. Closing every Connect window also switches to it.
2. Connect looks for a new version when it opens, when it comes back to the screen,
   and every 15 minutes while it is on screen.
3. Only the window where Update was tapped reloads; others ask separately. Guests in
   a meeting are never asked.
4. The release that introduces this reaches people who have Connect open only after
   they close and reopen it once.

## Phone messaging and navigation (feat/mobile-chat)

1. On phones the address decides whether the chat list or a chat shows, so the phone's
   Back and Forward move between them. Android's Back on the first screen sends the app
   to the background.
2. Everyone in a conversation can see who reacted; the database already gave them this.
   A reaction shows at once and is taken back if saving fails.

## Message replies, edits and deletions (migration 20261230100000)

1. People edit and delete only their own messages, with no time limit. An edit shows
   "Edited"; a deletion leaves "This message was deleted" and removes the text.
2. The audit log records who edited or deleted which message and when, never the text.
3. Messages can no longer be updated or deleted directly, only through these functions.
4. Deleting a message also removes its file (see "Private chat files").
5. On a phone, a chat is marked read only once it is open, not while the list shows.
6. Deploy order: apply the migration before the website.

## Private chat files (migration 20261230120000)

1. New chat files go to the private `chat-files` bucket; only the chat's members can open
   them, through links that expire within an hour. Someone who leaves loses access.
2. A file is removed with its message, by its sender, unless another message uses it.
3. Files sent earlier stay in the public `attachments` bucket and keep opening. QA had
   none; production must be counted, and moved if any, before the live release.
4. Avatars and logos still use the public `attachments` bucket. People can now
   delete only their own files there.
5. Deploy order: apply the migration before the website.

## Private note files (migration 20261230140000)

1. New files on contact and deal notes, including inbound email, go to the private
   `note-files` bucket. A file opens only for people who can read a note that uses it.
2. A note can only gain files its author uploaded, so knowing a file's path is not a way in.
3. `delete_note_attachments` removes a file once no note in any company uses it. It
   referred to tables that no longer exist, so it is fixed and must be deployed too.
4. Files saved earlier stay public until moved. QA had none; count production first.
5. Deploy order: migration, then the `delete_note_attachments` and `postmark` functions,
   then the website.

## Notes take their record's company (migration 20261230160000)

1. A note always belongs to the company of its contact or deal; the database sets it and
   ignores any company the caller sends. Notes follow a record that changes company.
2. The migration corrects notes already saved under the wrong company. QA had no notes;
   on production, count the notes that will change before applying it.
3. Contacts, client organisations and deals had the same gap: see migration 20261230180000.

## New records go to the right company (migration 20261230180000)

1. A new contact, client organisation or deal goes to the only company where the person may
   add it, otherwise to the company selected in the header. With "Group" selected the form
   and the imports ask. The choices come from the person's create permissions.
2. The database no longer assumes company 1. If the company is missing it uses the person's
   only company, or refuses with a clear message.
3. A client organisation added from inside a contact or deal form goes where that record
   goes. A CSV import only reuses client organisations of the company imported into.
4. Inbound email files a new contact under the sender's main company, and only matches
   contacts in the sender's companies. With no company, or several and no main one, the
   email is refused.
5. Existing records were not moved.
6. Deploy the migration, the `postmark` function and the website together: the older
   website does not send the company, so people in several companies cannot add records
   with it once the migration is applied.
7. Tasks had the same gap: see migration 20261230200000.

## Tasks take their record's company (migration 20261230200000)

1. A task belongs to the company of its contact, else its deal, else its project; the
   database sets it and ignores any other company the caller sends.
2. A task about none of these keeps the company it is given. If it is missing, the rule for
   new records applies: the person's only company, or a clear refusal.
3. Tasks, their history and their checklist follow a record that changes company. The
   person assigned is not changed, and may lose sight of the task if they do not work there.
4. The migration corrects tasks already saved under the wrong company. QA had none; on
   production, count the tasks that will change before applying it.
5. It needs migration 20261230180000 first. The older website keeps working with it.

## Micro-interactions (feat/micro-interactions)

1. Small feedback only, in `src/micro-interactions.css`, on controls where it explains a
   change or confirms an action. No animation library was added: CSS and Base UI cover it.
   Movement is skipped when the person asks for reduced motion.
2. Permanently deleting a project needs a hold of about one second, by
   pointer, Enter or Space. A screen reader's click acts at once, as it cannot hold. The
   database still decides who may delete.
3. The Upload button fills with the measured share of the files sent; other buttons show no
   progress, because theirs cannot be measured.
4. The search boxes widen only where the toolbar was measured to have room: Projects from
   1440 px, Quotations from 1600 px.
5. No magnetic buttons: in a work tool, buttons should stay where they are.

## Proforma and tax invoices, project payments, lead import (migration 20261230220000)

1. Every new invoice is a PROFORMA INVOICE (`GL-PI-2026-001`). When it is paid in full the
   database turns it into a TAX INVOICE with its own number (`GL-INV-2026-001`), dated that
   day in Dubai. The proforma number stays on it as a reference. Nobody can switch it by hand.
2. Invoices saved before this change were issued as tax invoices and stay tax invoices.
3. A part-paid invoice stays a proforma. UAE VAT rules on when a tax invoice is due after an
   advance or part payment should be confirmed with the accountant.
4. The client's TRN is optional (15 digits), because not every client is VAT registered.
5. Quotations and invoices have no Delete button any more (this replaces points 1, 4 and 5 of
   "Editing and deleting quotations and invoices" on the screen). The database rules on who
   may delete, and what, are unchanged.
6. Projects show contract amount - paid = balance, before VAT: the VAT inside each invoice
   payment is left out, and retention not yet billed stays in the balance. The advance counts
   as entered. If the advance is also invoiced and that invoice is paid, it counts twice, so
   the project page shows the advance and the invoice payments separately.
7. "Payment due" is what is unpaid on invoices already sent, with VAT.
8. The view `project_payments` lists only companies whose invoices the person may see; others
   see the contract amount alone, never a false "paid 0".
9. The leads import takes the contacts-style file (first_name, last_name, gender, title,
   company, email_work, phone_work). Each row becomes a contact and a lead in the first stage.
   The older columns (name, stage, amount, categories...) still work. Importing the same file
   twice creates the records twice.
10. Projects also show contract, paid and balance with VAT (migration 20261231100000). Projects
   store no VAT rate, so the contract uses the standard 5%. Paid with VAT is the money received:
   the advance as entered plus everything received on invoices. A zero-rated or exempt project
   would need its own rate.

## Ringing calls (31 December 2026)

1. Phones unlock sound at the end of a tap, not its start. Connect listened only for the start,
   so calls and chimes were silent on phones. It now listens for both, for as long as it is open.
2. A call reaches the person called in four ways: the live connection, a push, coming back to
   the page, and a look every 10 seconds. Any one of them rings.
3. The database's clock decides when a call is over. A wrong clock on a device no longer hides
   a call or cuts its ring short.
4. The caller hears a ringing tone. Android phones vibrate for an incoming call.
5. If Connect was not tapped since it was opened, browsers keep it silent. The system
   notification is shown instead, when the person allowed notifications.
6. An iPhone on silent stays silent for calls, as with other apps.
7. While Connect is closed, a call is a notification that sounds again every 5 seconds until
   it is tapped, dismissed or over. iPhones sound once. A true phone-style ring screen needs a
   native app. A call answered on another device keeps sounding here until its ring time ends.

## Install link (31 December 2026)

1. `/installs` is the link to share for Android, iPhone and computers. It is public, holds no
   company data, and installs the website app. Updates arrive through the Update button.
2. It offers no APK or iPhone file: a downloaded APK does not update itself, and iPhones
   install apps only from Apple or from Safari's Add to Home Screen.

## Tax invoices issued directly, quotations deletable again (migration 20270102100000)

1. A new invoice can be a PROFORMA (as before) or a TAX INVOICE issued at once. This replaces
   point 1 of "Proforma and tax invoices": the person creating it chooses. A direct tax invoice
   takes the next tax invoice number (`GL-INV-2027-001`), has no proforma number, and is dated
   its issue date. Leaving the type out still makes a proforma.
2. The type, the number and the tax invoice date still cannot be changed after saving, and a
   proforma paid in full still becomes a tax invoice by itself.
3. Quotations have a Delete action again, for people allowed to delete them, behind the
   hold-to-confirm dialog. This replaces point 5 of "Proforma and tax invoices" for quotations;
   invoices still have no Delete button. The database rules on who may delete are unchanged,
   and an approved quotation the database refuses to delete can be marked rejected instead.
4. Invoices have a Delete action again, on every invoice (proforma and tax), for people allowed
   to delete invoices, behind the hold-to-confirm dialog. This replaces "invoices still have no
   Delete button" in point 3. The database still refuses an invoice with payments recorded, so a
   paid invoice, including every proforma turned into a tax invoice by full payment, stays. UAE
   VAT practice normally cancels an issued tax invoice with a credit note rather than deleting it:
   to be confirmed with the accountant.
