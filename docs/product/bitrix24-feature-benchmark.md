# GroupCRM vs Bitrix24: feature benchmark

Written 2026-12-18 against `develop` at `07f261e1` (includes PRs #93-#95).
Bitrix24 side: public feature pages (https://www.bitrix24.com/features/) only.
GroupCRM side: code reading plus the live QA schema where noted. **No feature was
click-tested on QA for this benchmark**; "Implemented" means the code and database
support it, not that a person confirmed the flow end to end.

Status: **Done** implemented · **Partial** · **Missing** · **Broken** · **Risk**
security or policy risk · **Later** worth doing after higher priorities.

Evidence column names the folder / table / function to check.

## A. CRM

| Feature | Status | Evidence / note |
|---|---|---|
| Lead management | Done | `leads/` (list, create, show), `leads` table with owner, source, stage, follow-up date; record scope |
| Deal pipelines | Done | `deals/` Kanban, per-company stages (`ConvertLeadToProjectModal` stage map) |
| Contacts and client organisations | Done | `contacts/`, `companies/` (table `organizations`), CSV import/export, merge |
| Activities and follow-up reminders | Done | Notes, tasks with due dates; daily digest of overdue tasks, missed follow-ups and overdue invoices (`crm_send_overdue_reminders`, pg_cron, 2026-12-23) |
| Product catalogue | Missing | Quotation lines are free text; no `products` table |
| Quotations | Done | `quotes/`, server-assigned numbers, server-computed VAT/totals, milestones |
| Invoices | Done | `invoices/`, server numbering, VAT, retention |
| Payment tracking | Done | `crm_record_invoice_payment`, `invoice_payments` history, overpayment refused |
| E-signatures | Missing | — |
| Sales forecasting | Missing | Deals have amounts and expected close dates; no forecast view |
| Sales reports | Partial | `dashboard/DealsChart`, `DealsPipeline`, `performance/` page; no per-company finance report |
| Contact center (WhatsApp, email, web forms) | Partial | Edge functions `whatsapp`, `whatsapp-webhook`, `email-send`, `postmark` (inbound), `sms-send`; not verified on QA; Meta lead forms not seen |

## B. Tasks and projects

| Feature | Status | Evidence / note |
|---|---|---|
| Kanban / team board | Done | `work/TeamBoard.tsx`, My Day |
| Gantt | Partial | `projects/GanttTimelineTab.tsx` shows real milestones and project tasks (fixed 2026-12-23); no dependencies |
| Subtasks | Missing | no parent task column |
| Checklists | Missing | (keyword hits are unrelated) |
| Recurring tasks | Done | `task_recurrences`, `crm_generate_recurring_tasks` (runs when My Day opens) |
| Dependencies | Missing | — |
| Task approvals | Done | `awaiting_review` workflow enforced by trigger; reviewer ≠ assignee |
| Time tracking | Missing | — |
| Project teams | Done | `project_members`, `projects/TeamTab.tsx` |
| Milestones | Partial | `projects/MilestonesTab.tsx`; quotation payment milestones separate |
| Workload management | Partial | team board + daily reports; no capacity view |

## C. Communications

| Feature | Status | Evidence / note |
|---|---|---|
| One-to-one messages | Done | `messenger/NewDirectMessageDialog.tsx` |
| Group conversations / channels | Done | `NewChannelModal.tsx`, project channels |
| Message persistence | Done | `persistMessage.ts`, `crm_send_message` |
| Read receipts / unread counts | Done | `message_receipts`, `conversation_reads` |
| File attachments | Partial | attachments exist for notes; chat attachments not verified |
| Search | Partial | global search (`search/`) over CRM records; no message search |
| Notifications | Done | `user_notifications`, live bell, browser notification |
| Video meetings | Done | LiveKit, `meetings/`, host moderation |
| Guest invitations | Done | guest waiting room + admission edge functions |
| Internal employee invitations | Done | `inviteMeetingMembers`, company membership check |
| Meeting outcomes / minutes | Missing | no notes/action items tied to a meeting |
| Calendar | Partial | `calendar/` (2026-12-23): month and agenda views of tasks, lead follow-ups, expected closings and meetings; no drag-to-reschedule, week view or leave yet |

## D. Workflow automation

| Feature | Status | Evidence / note |
|---|---|---|
| Status triggers | Partial | database triggers per module (tasks workflow, finance), not user-configurable |
| Automated assignment | Missing | assignment is manual (scope-checked) |
| Approval workflows | Partial | task review, access requests; no generic approvals (expenses, leave) |
| Notifications on events | Done | `crm_notify` from triggers/RPCs |
| Scheduled jobs | Partial | pg_cron on QA: meeting reminders, direct-call expiry, notification purge, daily overdue reminders; membership expiry and recurring tasks still run on page open |
| Escalations | Missing | — |
| Business rules engine | Missing | rules are code; acceptable for now |
| Audit logs | Done | `user_access_audit_events` (insert-only), meeting audit, task activity |

## E. Collaboration

| Feature | Status | Evidence / note |
|---|---|---|
| Company feed | Done | `feed/`, server-set author, likes/comments via RPC |
| Recognition badges | Done | appreciation posts name a real colleague, chosen by people |
| Shared documents | Partial | project documents/NOC log with links; `drive-proxy` function; no document storage UI |
| Team directory | Partial | Users & access lists people; no employee directory for staff |
| Departments / reporting lines | Done | `departments`, `manager_user_id`, Organisation tab |
| Employee lifecycle | Done | temporary access, offboarding with handover, access requests and reviews |
| Polls, knowledge base | Missing | — |

## F. Analytics

| Feature | Status | Evidence / note |
|---|---|---|
| Dashboards | Partial | `dashboard/` widgets; mobile dashboard |
| Sales performance | Partial | deals chart / pipeline |
| Task completion | Partial | `performance/PerformancePage.tsx` from tasks, deals, reports |
| Project health | Partial | project progress/stages; no health indicator |
| Financial reporting | Missing | invoices/payments exist; no receivables/aging report |
| Employee performance | **Risk** | Dashboard widget removed 2026-12-23. Still open: `performance/PerformancePage.tsx` spotlights an automatic "Top Contributor". Was: `EmployeeOfTheMonthWidget.tsx` auto-scored people (`completedTasks*10 + wonDeals*20`) and names a winner. Project security rule 7: automation never decides awards. Needs a product decision (remove, or make it a human nomination) |
| Management KPIs | Partial | widgets only |

## G. UX and mobile

| Feature | Status | Evidence / note |
|---|---|---|
| Responsive navigation | Done | mobile layouts, mobile dashboard |
| Fast record search | Done | global search button |
| Consistent filters | Partial | Atomic list filters; custom modules vary |
| Saved views | Partial | `hooks/saved-queries.tsx` (Atomic list saved queries); not in custom modules |
| Role-aware interface | Done | `canAccess` + `crm_my_permissions`, live permission refresh |
| Bulk operations | Partial | contact bulk tags, bulk export |
| Loading / error states | Partial | improved in PR #94 for forms; not uniform |
| Accessible forms | Partial | validated forms with field messages and focus (PR #94); no a11y lint |
| Arabic / RTL | Missing | English and French catalogues only |
| Two-step login for admins | Missing | `mfa-setup` function is a prototype; native Supabase MFA planned |

## Summary

- **Strong:** core CRM, finance documents, tasks with review/recurrence, meetings
  with guests, messenger, feed, access control and employee lifecycle.
- **Broken / risk to fix first:** Gantt mock phases; Employee-of-the-Month auto
  award (rule 7); admin two-step login missing.
- **Biggest gaps:** scheduled jobs, product catalogue, subtasks/checklists/
  dependencies, calendar, Arabic/RTL, financial reporting.

Priorities and sequencing: `groupcrm-feature-roadmap.md`.
