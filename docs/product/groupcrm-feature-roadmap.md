# GroupCRM feature roadmap

Written 2026-12-18 from `bitrix24-feature-benchmark.md`. Ordered by business value,
dependencies and operational risk. Each item is one branch from `develop` and one PR.
Effort: S (≤1 day), M (2-4 days), L (a week or more).

## Now: stability and trust

| # | Item | Why now | Effort |
|---|---|---|---|
| 1 | Fix CI (`npm test` failing on every develop run since 2026-12-17) | A red pipeline hides real regressions; nothing can be called verified | S |
| 2 | Admin two-step login (native Supabase TOTP MFA, recovery path first) | Admins can change everyone's access; password-only today | M |
| 3 | Employee-of-the-Month widget: replace automatic award with human nomination or remove | Conflicts with security rule 7 | S |
| 4 | Gantt tab: remove invented phases; show real tasks and milestones only | Shows false information to managers | S |
| 5 | Security Advisor / `supabase db lint` warnings on QA | Catch policy and function hardening gaps | S-M |
| 6 | Full regression pass on QA (two users, two companies) | Many large merges landed 2026-12-18 | M |

## Next: operations

| # | Item | Depends on | Effort |
|---|---|---|---|
| 7 | Scheduled jobs (Supabase Cron / pg_cron on QA): membership expiry, recurring tasks, follow-up reminders, overdue invoices | platform enablement | M |
| 8 | Receivables report: invoices by status, aging, payments received per company | finance (done) | M |
| 9 | ~~Checklists on tasks~~ Done 2026-12-19 (`task_checklist_items`, task drawer, card progress). Subtasks as separate assignable tasks: not built | task workflow (done) | M |
| 10 | Meeting outcomes: notes and action items that create tasks | meetings, tasks | M |
| 11 | Shared calendar (meetings + task due dates + leave later) | — | M-L |
| 12 | Arabic catalogue and RTL layout | polyglot i18n (present) | L |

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
