# GroupCRM feature roadmap

Written 2026-12-18 from `bitrix24-feature-benchmark.md`. Ordered by business value,
dependencies and operational risk. Each item is one branch from `develop` and one PR.
Effort: S (≤1 day), M (2-4 days), L (a week or more).

## Now: stability and trust

| # | Item | Why now | Effort |
|---|---|---|---|
| 1 | Fix CI (`npm test` failing on every develop run since 2026-12-17) | A red pipeline hides real regressions; nothing can be called verified | S |
| 2 | Admin two-step login (native Supabase TOTP MFA, recovery path first) | Admins can change everyone's access; password-only today | M |
| 3 | ~~Employee-of-the-Month widget~~ Done 2026-12-23: removed from the dashboard; recognition stays in feed appreciation posts | Conflicts with security rule 7 | S |
| 4 | ~~Gantt tab~~ Done 2026-12-23: real milestones and project tasks only, dates from the records | Shows false information to managers | S |
| 5 | Security Advisor / `supabase db lint` warnings on QA | Catch policy and function hardening gaps | S-M |
| 6 | Full regression pass on QA (two users, two companies) | Many large merges landed 2026-12-18 | M |

## Next: operations

| # | Item | Depends on | Effort |
|---|---|---|---|
| 7 | Scheduled jobs (Supabase Cron / pg_cron on QA): ~~follow-up reminders, overdue invoices~~ done 2026-12-23 as a daily digest (with overdue tasks); still to move to jobs: membership expiry, recurring tasks | platform enablement | M |
| 8 | Receivables report: invoices by status, aging, payments received per company | finance (done) | M |
| 9 | Subtasks and checklists on tasks | task workflow (done) | M |
| 10 | ~~Meeting outcomes~~ Done 2026-12-19: notes, decisions and action items on the meeting page; action items become tasks | meetings, tasks | M |
| 11 | ~~Shared calendar~~ v1 done 2026-12-23: month + agenda over tasks, lead follow-ups, expected closings and meetings; drag-to-reschedule, week view and leave later | — | M-L |
| 12 | Arabic catalogue and RTL layout | polyglot i18n (present) | L |
| 13 | ~~Direct calls~~ Done 2026-12-19: ring one colleague (voice or video) with Accept / Decline, missed-call notice, "Calls" permission in Users & access | meetings, RBAC | M |

## Zoho CRM ideas (written 2026-12-19, one PR each, in this order)

| # | Item | Effort |
|---|---|---|
| Z1 | ~~Duplicate check~~ Done 2026-12-19: same phone or email on a lead or contact of the company, details only when the person may open the record | S |
| Z2 | Lead assignment rules (by source or round-robin, only to assignable people) | M |
| Z3 | ~~Stage rules~~ Done 2026-12-19 for deals: required details before a stage, enforced in the database (approval step later, with generic approvals) | M |
| Z4 | Email and WhatsApp templates with merge fields, per company | M |
| Z5 | Web-to-lead forms for the three company websites (captcha, rate limit, duplicate check) | M |
| Z6 | Workflow rules and reminders (needs scheduled jobs, item 7) | M |
| Z7 | Sales targets and forecast (numbers only, no rankings that decide pay or awards) | M |
| Z8 | Record timeline: who changed stage, amount or owner, from the audit log | M |

## Later

| Item | Note |
|---|---|
| Product catalogue feeding quotation lines | needs pricing rules per company |
| Sales forecast (weighted pipeline per company) | needs reliable stage probabilities |
| Task dependencies + real Gantt (e.g. frappe-gantt, MIT) | after subtasks |
| Time tracking | needs a policy decision: tracking work time, never monitoring (rule 7) |
| Generic approvals (expenses, leave) | builds on access-request pattern |
| Automated assignment / escalation rules | after scheduled jobs |
| Message search and chat attachments review | messenger |
| Accessibility lint (eslint-plugin-jsx-a11y, MIT) | add as warnings first |
| Error monitoring (@sentry/react, MIT) | after a data-handling decision |

## Not planned

- Website / online store builder, marketing campaigns, CoPilot-style AI features:
  outside GroupCRM's purpose for now.
- Anything that monitors keystrokes, screens, clicks or private chats, or lets
  software decide employment or awards (rule 7).
